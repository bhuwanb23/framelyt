import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  GraphChangeProposal,
  GraphChangeProposalCreate,
  GraphProposalApplyReport,
  GraphProposalDecision,
  GraphProposalOp,
  GraphProposalOpResult,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { ProductBrainService } from "../product-brain/product-brain.service.js";
import { RelationshipsService } from "../relationships/relationships.service.js";
import { GraphProjectionService } from "./graph-projection.service.js";
import { computeImpact } from "./graph-impact.js";

/**
 * Graph change proposals (3.12.15/16). The graph builds structured operations
 * from a selection + impact analysis and stores them as a proposal with
 * approval-workflow semantics mirroring ApprovalsService (proposer ≠ approver,
 * owner/admin approve, stale-base rejection). Application (3.12.16) executes
 * ops exclusively through the owning domain services (ProductBrainService /
 * RelationshipsService), which already write the ChangesService audit trail —
 * the graph implements no mutation engine of its own.
 */
@Injectable()
export class GraphProposalsService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(GraphProjectionService) private readonly projection: GraphProjectionService,
    @Inject(ProductBrainService) private readonly productBrain: ProductBrainService,
    @Inject(RelationshipsService) private readonly relationships: RelationshipsService,
  ) {}

  private toDto(row: {
    id: string;
    projectId: string;
    title: string;
    status: string;
    opsJson: string;
    affectedJson: string;
    baseVersionsJson: string;
    proposedBy: string;
    decidedBy: string | null;
    applyReportJson?: string | null;
    createdAt: Date;
  }): GraphChangeProposal {
    return {
      id: row.id,
      projectId: row.projectId,
      title: row.title,
      status: row.status as GraphChangeProposal["status"],
      ops: JSON.parse(row.opsJson) as GraphProposalOp[],
      affected: JSON.parse(row.affectedJson),
      baseVersions: JSON.parse(row.baseVersionsJson) as Record<string, number>,
      proposedBy: row.proposedBy,
      decidedBy: row.decidedBy,
      applyReport: row.applyReportJson
        ? (JSON.parse(row.applyReportJson) as GraphChangeProposal["applyReport"])
        : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async loadProposal(projectId: string, proposalId: string) {
    const row = await prisma.graphChangeProposal.findFirst({
      where: { id: proposalId, projectId },
    });
    if (!row) throw new NotFoundException("Graph change proposal not found");
    return row;
  }

  /** Build ops from the anchor selection + impact, store as DRAFT proposal. */
  async createProposal(
    userId: string,
    projectId: string,
    input: GraphChangeProposalCreate,
  ): Promise<GraphChangeProposal> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "propose graph changes");
    if (project.status === "ARCHIVED") {
      throw new BadRequestException(
        "This project is archived. Restore it before proposing changes.",
      );
    }
    const neighborhood = await this.projection.projectNeighborhood(userId, input.entityId, {
      depth: 3,
    });
    const anchor = neighborhood.nodes.find((n) => n.id === input.entityId);
    if (!anchor) throw new NotFoundException("Entity not found in this project");

    const ops: GraphProposalOp[] = [];
    if (input.title !== undefined || input.status !== undefined) {
      ops.push({
        type: "UPDATE_ENTITY",
        entityId: input.entityId,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      });
    }
    if (input.archive === true) {
      ops.push({ type: "ARCHIVE_ENTITY", entityId: input.entityId });
    }
    if (input.unlink === true) {
      for (const e of neighborhood.edges) {
        if (e.sourceId === input.entityId || e.targetId === input.entityId) {
          ops.push({ type: "REMOVE_RELATIONSHIP", edgeId: e.id });
        }
      }
    }
    if (ops.length === 0) {
      throw new BadRequestException("Nothing to propose: pass title, status, archive, or unlink");
    }

    const impact = computeImpact(
      neighborhood,
      input.entityId,
      input.archive === true ? "ARCHIVE" : "UPDATE",
    );
    const affected = impact.affectedNodes.map((n) => ({
      entityId: n.entityId,
      kind: n.kind,
      title: n.title,
      depth: n.depth,
      direct: n.direct,
    }));

    const ids = [input.entityId, ...affected.map((a) => a.entityId)];
    const versions = await prisma.productEntity.findMany({
      where: { id: { in: ids } },
      select: { id: true, version: true },
    });
    const baseVersions: Record<string, number> = {};
    for (const v of versions) baseVersions[v.id] = v.version;

    const row = await prisma.graphChangeProposal.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        title: input.title ?? `Graph proposal for "${anchor.title}"`,
        status: "DRAFT",
        opsJson: JSON.stringify(ops),
        affectedJson: JSON.stringify(affected),
        baseVersionsJson: JSON.stringify(baseVersions),
        proposedBy: userId,
      },
    });
    return this.toDto(row);
  }

  async listProposals(userId: string, projectId: string): Promise<GraphChangeProposal[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.graphChangeProposal.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => this.toDto(r));
  }

  async getProposal(
    userId: string,
    projectId: string,
    proposalId: string,
  ): Promise<GraphChangeProposal> {
    await this.authz.assertProjectAccess(userId, projectId);
    return this.toDto(await this.loadProposal(projectId, proposalId));
  }

  /** Owner/admin only, mirroring ApprovalsService.assertApprover (private there). */
  private assertApprover(role: string, action: string): void {
    if (role !== "owner" && role !== "admin") {
      throw new ForbiddenException(`You do not have permission to ${action}`);
    }
  }

  private parseReport(row: { applyReportJson: string | null }): GraphProposalApplyReport {
    if (!row.applyReportJson) return { approvedIndexes: null, results: [] };
    try {
      const parsed = JSON.parse(row.applyReportJson) as GraphProposalApplyReport;
      return {
        approvedIndexes: parsed.approvedIndexes ?? null,
        results: Array.isArray(parsed.results) ? parsed.results : [],
      };
    } catch {
      return { approvedIndexes: null, results: [] };
    }
  }

  /** DRAFT -> PENDING. Proposer only. */
  async submitProposal(
    userId: string,
    projectId: string,
    proposalId: string,
  ): Promise<GraphChangeProposal> {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await this.loadProposal(projectId, proposalId);
    if (row.proposedBy !== userId) {
      throw new ForbiddenException("Only the proposer can submit this proposal");
    }
    if (row.status !== "DRAFT") {
      throw new ConflictException(`Cannot submit a proposal in status ${row.status}`);
    }
    const updated = await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: { status: "PENDING" },
    });
    return this.toDto(updated);
  }

  /** PENDING -> APPROVED. Owner/admin, proposer != approver, stale-base gate. */
  async approveProposal(
    userId: string,
    projectId: string,
    proposalId: string,
    decision?: GraphProposalDecision,
  ): Promise<GraphChangeProposal> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.assertApprover(role, "approve graph changes");
    const row = await this.loadProposal(projectId, proposalId);
    if (row.proposedBy === userId) {
      throw new ForbiddenException("The proposer cannot approve their own proposal");
    }
    if (row.status !== "PENDING") {
      throw new ConflictException(`Cannot approve a proposal in status ${row.status}`);
    }
    const baseVersions = JSON.parse(row.baseVersionsJson) as Record<string, number>;
    const ids = Object.keys(baseVersions);
    const live = await prisma.productEntity.findMany({
      where: { id: { in: ids } },
      select: { id: true, version: true },
    });
    const liveById = new Map(live.map((r) => [r.id, r.version]));
    const drifted = ids.filter((id) => liveById.get(id) !== baseVersions[id]);
    if (drifted.length > 0) {
      throw new ConflictException(
        `Graph changed since this proposal was made (stale base for: ${drifted.join(", ")}). Re-prepare the proposal.`,
      );
    }
    const report: GraphProposalApplyReport = {
      approvedIndexes: decision?.opIndexes ?? null,
      results: [],
    };
    const updated = await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: {
        status: "APPROVED",
        decidedBy: userId,
        decidedAt: new Date(),
        applyReportJson: JSON.stringify(report),
      },
    });
    return this.toDto(updated);
  }

  /** PENDING -> REJECTED. Owner/admin, proposer != approver. */
  async rejectProposal(
    userId: string,
    projectId: string,
    proposalId: string,
  ): Promise<GraphChangeProposal> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.assertApprover(role, "reject graph changes");
    const row = await this.loadProposal(projectId, proposalId);
    if (row.proposedBy === userId) {
      throw new ForbiddenException("The proposer cannot reject their own proposal");
    }
    if (row.status !== "PENDING") {
      throw new ConflictException(`Cannot reject a proposal in status ${row.status}`);
    }
    const updated = await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: { status: "REJECTED", decidedBy: userId, decidedAt: new Date() },
    });
    return this.toDto(updated);
  }

  /** DRAFT/PENDING -> CANCELLED. Proposer only. */
  async cancelProposal(
    userId: string,
    projectId: string,
    proposalId: string,
  ): Promise<GraphChangeProposal> {
    await this.authz.assertProjectAccess(userId, projectId);
    const row = await this.loadProposal(projectId, proposalId);
    if (row.proposedBy !== userId) {
      throw new ForbiddenException("Only the proposer can cancel this proposal");
    }
    if (row.status !== "DRAFT" && row.status !== "PENDING") {
      throw new ConflictException(`Cannot cancel a proposal in status ${row.status}`);
    }
    const updated = await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: { status: "CANCELLED" },
    });
    return this.toDto(updated);
  }

  private async applyOp(userId: string, proposalId: string, op: GraphProposalOp): Promise<void> {
    const reason = `Graph proposal ${proposalId}`;
    switch (op.type) {
      case "UPDATE_ENTITY": {
        if (op.title === undefined && op.status === undefined) {
          throw new BadRequestException("UPDATE_ENTITY needs a title or status");
        }
        const live = await prisma.productEntity.findUnique({
          where: { id: op.entityId },
          select: { version: true },
        });
        if (!live) throw new NotFoundException(`Entity ${op.entityId} not found`);
        await this.productBrain.updateEntity(userId, op.entityId, {
          ...(op.title !== undefined ? { title: op.title } : {}),
          ...(op.status !== undefined ? { status: op.status } : {}),
          expectedVersion: live.version,
          reason,
        });
        return;
      }
      case "ARCHIVE_ENTITY":
        await this.productBrain.archiveEntity(userId, op.entityId);
        return;
      case "ADD_RELATIONSHIP":
        await this.relationships.createRelationship(userId, op.sourceId, {
          targetId: op.targetId,
          type: op.relationshipType,
          verificationStatus: "UNVERIFIED",
          reason,
        });
        return;
      case "REMOVE_RELATIONSHIP":
        await this.relationships.removeRelationship(userId, op.edgeId);
        return;
    }
  }

  /**
   * APPROVED (or retry of PARTIALLY_APPLIED) -> APPLIED / PARTIALLY_APPLIED.
   * Executes each approved op exclusively through the owning domain service.
   * Per-op failures are recorded, never thrown mid-batch.
   */
  async applyProposal(
    userId: string,
    projectId: string,
    proposalId: string,
  ): Promise<GraphChangeProposal> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.assertApprover(role, "apply graph changes");
    const row = await this.loadProposal(projectId, proposalId);
    if (row.status !== "APPROVED" && row.status !== "PARTIALLY_APPLIED") {
      throw new ConflictException(`Cannot apply a proposal in status ${row.status}`);
    }
    const ops = JSON.parse(row.opsJson) as GraphProposalOp[];
    const prior = this.parseReport(row);
    const approved =
      prior.approvedIndexes === null
        ? new Set(ops.map((_, i) => i))
        : new Set(prior.approvedIndexes);
    const priorByIndex = new Map(prior.results.map((r) => [r.index, r]));

    await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: { status: "APPLYING" },
    });

    const results: GraphProposalOpResult[] = [];
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i]!;
      if (!approved.has(i)) {
        results.push({ index: i, type: op.type, ok: false, skipped: true });
        continue;
      }
      const prev = priorByIndex.get(i);
      if (prev?.ok) {
        results.push(prev);
        continue;
      }
      try {
        await this.applyOp(userId, row.id, op);
        results.push({ index: i, type: op.type, ok: true });
      } catch (err) {
        if (op.type === "REMOVE_RELATIONSHIP" && err instanceof NotFoundException) {
          results.push({ index: i, type: op.type, ok: true, skipped: true });
          continue;
        }
        results.push({
          index: i,
          type: op.type,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const approvedResults = results.filter((r) => approved.has(r.index));
    const allOk = approvedResults.every((r) => r.ok);
    const report: GraphProposalApplyReport = {
      approvedIndexes: prior.approvedIndexes,
      results,
    };
    const updated = await prisma.graphChangeProposal.update({
      where: { id: row.id },
      data: {
        status: allOk ? "APPLIED" : "PARTIALLY_APPLIED",
        applyReportJson: JSON.stringify(report),
      },
    });
    return this.toDto(updated);
  }
}
