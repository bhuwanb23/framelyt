import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  parseEntityPayload,
  REQUIREMENT_EVENT,
  REQUIREMENT_LIFECYCLE_TRANSITIONS,
  type BulkCreateRequirementsInput,
  type BulkCreateRequirementsResult,
  type CreateRequirementInput,
  type RequirementDto,
  type RequirementHierarchyNode,
  type RequirementLifecycle,
  type RequirementListQuery,
  type UpdateRequirementInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { withComputedScore } from "./prioritization-score.js";
import {
  lifecycleToEntityStatus,
  parsePayload,
  snapshotOf,
  toRequirementDto,
  type RequirementEntityRow,
} from "./requirements.mappers.js";

async function writeAudit(
  actorId: string,
  action: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      action,
      entity: "requirement",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

function setOrDelete(obj: Record<string, unknown>, key: string, value: unknown): void {
  if (value === undefined) return;
  if (value === null) {
    delete obj[key];
    return;
  }
  obj[key] = value;
}

/**
 * Stage 3.8 Requirements domain service. Canonical rows are ProductEntity
 * (type REQUIREMENT); this service owns lifecycle, hierarchy, REQ keys and
 * immutable revision snapshots on top of the Product Brain identity.
 */
@Injectable()
export class RequirementsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadForWrite(userId: string, entityId: string) {
    const row = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!row || row.type !== "REQUIREMENT") throw new NotFoundException("Requirement not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    this.authz.assertRole(role, "member", "modify requirements");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before editing requirements.",
      );
    }
    return { row: row as unknown as RequirementEntityRow, project };
  }

  private async loadForRead(userId: string, entityId: string) {
    const row = await prisma.productEntity.findUnique({ where: { id: entityId } });
    if (!row || row.type !== "REQUIREMENT") throw new NotFoundException("Requirement not found");
    await this.authz.assertProjectAccess(userId, row.projectId);
    return row as unknown as RequirementEntityRow;
  }

  /** Parent must be a REQUIREMENT in the same project; walks ancestors to reject cycles. */
  private async assertValidParent(
    projectId: string,
    parentId: string | null,
    selfId?: string,
  ): Promise<void> {
    if (!parentId) return;
    if (selfId && parentId === selfId) {
      throw new BadRequestException("A requirement cannot be its own parent.");
    }
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (selfId && cursor === selfId) {
        throw new BadRequestException("Hierarchy cycle detected.");
      }
      const row = await prisma.productEntity.findUnique({
        where: { id: cursor },
        select: { projectId: true, type: true, payloadJson: true },
      });
      if (!row || row.type !== "REQUIREMENT" || row.projectId !== projectId) {
        throw new NotFoundException("Parent requirement not found in this project");
      }
      const payload = parsePayload(row.payloadJson);
      cursor = typeof payload.parentId === "string" ? payload.parentId : null;
    }
  }

  async createRequirement(
    userId: string,
    projectId: string,
    input: CreateRequirementInput,
  ): Promise<RequirementDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create requirements");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating requirements.",
      );
    }
    if (input.parentId) await this.assertValidParent(projectId, input.parentId);

    const base: Record<string, unknown> = {
      statement: input.description,
      reqType: input.reqType ?? "FUNCTIONAL",
      lifecycle: "DRAFT",
      scope: input.scope ?? "CANDIDATE",
      origin: input.origin ?? "EXPLICIT",
    };
    if (input.priority !== undefined) base.priority = input.priority;
    if (input.prioritization !== undefined) {
      base.prioritization = withComputedScore(input.prioritization);
    }
    if (input.parentId) base.parentId = input.parentId;
    setOrDelete(base, "rationale", input.rationale);
    setOrDelete(base, "businessObjective", input.businessObjective);
    setOrDelete(base, "targetUser", input.targetUser);
    if (input.ownerId) base.ownerId = input.ownerId;
    setOrDelete(base, "releaseTarget", input.releaseTarget);
    setOrDelete(base, "riskLevel", input.riskLevel);
    setOrDelete(base, "verificationMethod", input.verificationMethod);
    if (input.openQuestions !== undefined) base.openQuestions = input.openQuestions;
    if (input.criteriaException !== undefined) base.criteriaException = input.criteriaException;
    if (input.acceptanceCriteria !== undefined) {
      base.acceptanceCriteria = input.acceptanceCriteria.map((c) => ({
        ...c,
        id: c.id ?? randomUUID(),
      }));
    }

    const row = await prisma.$transaction(async (tx) => {
      const counter = await tx.project.update({
        where: { id: projectId },
        data: { requirementSeq: { increment: 1 } },
        select: { requirementSeq: true },
      });
      const key = `REQ-${String(counter.requirementSeq).padStart(3, "0")}`;
      const payload = parseEntityPayload("REQUIREMENT", { ...base, key });
      const entity = await tx.productEntity.create({
        data: {
          workspaceId: project.workspaceId,
          projectId,
          type: "REQUIREMENT",
          title: input.title,
          status: "DRAFT",
          payloadJson: JSON.stringify(payload),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await tx.requirementRevision.create({
        data: {
          entityId: entity.id,
          projectId,
          version: entity.version,
          snapshotJson: JSON.stringify(snapshotOf(entity as unknown as RequirementEntityRow)),
          changeReason: null,
          createdById: userId,
        },
      });
      return entity;
    });
    const dto = toRequirementDto(row as unknown as RequirementEntityRow);
    await writeAudit(userId, REQUIREMENT_EVENT.created, row.id, project.workspaceId, {
      key: dto.key,
    });
    return dto;
  }

  async listRequirements(
    userId: string,
    projectId: string,
    query: RequirementListQuery = {},
  ): Promise<RequirementDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "REQUIREMENT" },
      orderBy: { createdAt: "asc" },
      take: 500,
    });
    let dtos = (rows as unknown as RequirementEntityRow[]).map(toRequirementDto);
    dtos = dtos.filter((d) => query.lifecycle === "ARCHIVED" || d.lifecycle !== "ARCHIVED");
    if (query.lifecycle) dtos = dtos.filter((d) => d.lifecycle === query.lifecycle);
    if (query.reqType) dtos = dtos.filter((d) => d.reqType === query.reqType);
    if (query.scope) dtos = dtos.filter((d) => d.scope === query.scope);
    if (query.search) {
      const needle = query.search.toLowerCase();
      dtos = dtos.filter(
        (d) =>
          d.title.toLowerCase().includes(needle) ||
          d.description.toLowerCase().includes(needle) ||
          d.key.toLowerCase().includes(needle),
      );
    }
    return dtos;
  }

  async getRequirement(userId: string, entityId: string): Promise<RequirementDto> {
    const row = await this.loadForRead(userId, entityId);
    return toRequirementDto(row);
  }

  async updateRequirement(
    userId: string,
    entityId: string,
    input: UpdateRequirementInput,
  ): Promise<RequirementDto> {
    const { row, project } = await this.loadForWrite(userId, entityId);
    const current = toRequirementDto(row);
    const nextLifecycle: RequirementLifecycle = input.lifecycle ?? current.lifecycle;

    if (row.status === "ARCHIVED" && nextLifecycle !== "ARCHIVED" && nextLifecycle !== "DRAFT") {
      throw new ConflictException(
        "This requirement is archived. Restore it (lifecycle DRAFT) before editing.",
      );
    }
    if (input.lifecycle && input.lifecycle !== current.lifecycle) {
      if (!REQUIREMENT_LIFECYCLE_TRANSITIONS[current.lifecycle].includes(input.lifecycle)) {
        throw new BadRequestException(
          `Illegal lifecycle move ${current.lifecycle} -> ${input.lifecycle}.`,
        );
      }
    }
    if (input.parentId !== undefined && input.parentId !== current.parentId) {
      await this.assertValidParent(row.projectId, input.parentId, entityId);
    }

    const merged: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    if (input.description !== undefined) merged.statement = input.description;
    setOrDelete(merged, "reqType", input.reqType);
    setOrDelete(merged, "priority", input.priority);
    setOrDelete(merged, "scope", input.scope);
    if (input.prioritization !== undefined) {
      if (input.prioritization === null) delete merged.prioritization;
      else merged.prioritization = withComputedScore(input.prioritization);
    }
    setOrDelete(merged, "parentId", input.parentId);
    setOrDelete(merged, "rationale", input.rationale);
    setOrDelete(merged, "businessObjective", input.businessObjective);
    setOrDelete(merged, "targetUser", input.targetUser);
    setOrDelete(merged, "ownerId", input.ownerId);
    setOrDelete(merged, "assignedReviewerId", input.assignedReviewerId);
    setOrDelete(merged, "releaseTarget", input.releaseTarget);
    setOrDelete(merged, "riskLevel", input.riskLevel);
    setOrDelete(merged, "verificationMethod", input.verificationMethod);
    setOrDelete(merged, "openQuestions", input.openQuestions);
    setOrDelete(merged, "origin", input.origin);
    setOrDelete(merged, "criteriaException", input.criteriaException);
    setOrDelete(merged, "acceptanceCriteria", input.acceptanceCriteria);
    merged.lifecycle = nextLifecycle;
    // 3.8.15 approval gate: APPROVED requires criteria or the recorded exception.
    if (nextLifecycle === "APPROVED") {
      const criteria = Array.isArray(merged.acceptanceCriteria) ? merged.acceptanceCriteria : [];
      if (criteria.length === 0 && merged.criteriaException !== true) {
        throw new BadRequestException(
          "Approval requires acceptance criteria or the recorded exception (criteriaException).",
        );
      }
    }
    const payload = parseEntityPayload("REQUIREMENT", merged);

    const result = await prisma.productEntity.updateMany({
      where: { id: entityId, version: input.expectedVersion },
      data: {
        version: { increment: 1 },
        title: input.title ?? row.title,
        status: lifecycleToEntityStatus(nextLifecycle),
        payloadJson: JSON.stringify(payload),
        updatedBy: userId,
        archivedAt: nextLifecycle === "ARCHIVED" ? new Date() : null,
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Requirement changed since you loaded it (version conflict). Reload and try again.",
      );
    }
    const fresh = (await prisma.productEntity.findUnique({
      where: { id: entityId },
    })) as unknown as RequirementEntityRow;
    await prisma.requirementRevision.create({
      data: {
        entityId,
        projectId: row.projectId,
        version: fresh.version,
        snapshotJson: JSON.stringify(snapshotOf(fresh)),
        changeReason: input.changeReason ?? null,
        createdById: userId,
      },
    });
    await writeAudit(userId, REQUIREMENT_EVENT.updated, entityId, project.workspaceId, {
      version: fresh.version,
      lifecycle: nextLifecycle,
    });
    if (input.lifecycle && input.lifecycle !== current.lifecycle) {
      const specific: Partial<Record<RequirementLifecycle, string>> = {
        SUBMITTED: REQUIREMENT_EVENT.submitted,
        APPROVED: REQUIREMENT_EVENT.approved,
        CHANGES_REQUESTED: REQUIREMENT_EVENT.rejected,
        SUPERSEDED: REQUIREMENT_EVENT.superseded,
        ARCHIVED: REQUIREMENT_EVENT.archived,
      };
      const action = specific[input.lifecycle];
      if (action) {
        await writeAudit(userId, action, entityId, project.workspaceId, {
          from: current.lifecycle,
          to: input.lifecycle,
        });
      }
    }
    return toRequirementDto(fresh);
  }

  /**
   * 3.8.4/3.8.5 apply path: bulk-create from preview selections. Exact
   * normalized-title duplicates against existing requirements are skipped
   * (reported, never silently merged). Evidence excerpts stamp SourceReference rows.
   */
  async bulkCreateRequirements(
    userId: string,
    projectId: string,
    input: BulkCreateRequirementsInput,
  ): Promise<BulkCreateRequirementsResult> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create requirements");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating requirements.",
      );
    }
    const normalize = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
    const existing = await prisma.productEntity.findMany({
      where: { projectId, type: "REQUIREMENT" },
      select: { title: true },
      take: 500,
    });
    const seen = new Set(existing.map((e) => normalize(e.title)));
    const created: RequirementDto[] = [];
    const skippedTitles: string[] = [];
    for (const item of input.requirements) {
      const norm = normalize(item.title);
      if (seen.has(norm)) {
        skippedTitles.push(item.title);
        continue;
      }
      const dto = await this.createRequirement(userId, projectId, {
        title: item.title,
        description: item.description,
        reqType: item.reqType,
        priority: item.priority,
        scope: item.scope,
        parentId: item.parentId,
        rationale: item.rationale,
        businessObjective: item.businessObjective,
        targetUser: item.targetUser,
        riskLevel: item.riskLevel,
        verificationMethod: item.verificationMethod,
        openQuestions: item.openQuestions,
        origin: item.origin,
        criteriaException: item.criteriaException,
        acceptanceCriteria: item.acceptanceCriteria,
      });
      seen.add(norm);
      if (item.sourceExcerpt || item.sourceLocation) {
        await prisma.sourceReference.create({
          data: {
            entityId: dto.id,
            sourceId: null,
            sourceLocation: item.sourceLocation ?? "Imported source",
            excerpt: item.sourceExcerpt ?? null,
            verificationStatus: "UNVERIFIED",
            createdBy: userId,
          },
        });
      }
      created.push(dto);
    }
    return { created, skippedTitles };
  }

  /** 3.8.6: parent/child tree from the flat list. Orphans and cycle leftovers surface as roots. */
  async getHierarchy(userId: string, projectId: string): Promise<RequirementHierarchyNode[]> {
    const all = await this.listRequirements(userId, projectId, {});
    const nodes = new Map<string, RequirementHierarchyNode>(
      all.map((r) => [r.id, { requirement: r, children: [] }]),
    );
    const roots: RequirementHierarchyNode[] = [];
    for (const r of all) {
      const node = nodes.get(r.id)!;
      const parent = r.parentId ? nodes.get(r.parentId) : undefined;
      if (parent && parent !== node) parent.children.push(node);
      else roots.push(node);
    }
    const reachable = new Set<string>();
    const visit = (node: RequirementHierarchyNode): void => {
      if (reachable.has(node.requirement.id)) return;
      reachable.add(node.requirement.id);
      node.children.forEach(visit);
    };
    roots.forEach(visit);
    for (const r of all) {
      if (!reachable.has(r.id)) {
        const node = nodes.get(r.id)!;
        roots.push(node);
        visit(node);
      }
    }
    return roots;
  }
}
