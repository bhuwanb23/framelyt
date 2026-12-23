import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  CreateDecisionEvidenceInput,
  DecisionEvidenceDto,
  DecisionProvenance,
  RationaleCompleteness,
  UpdateDecisionEvidenceInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import { DecisionsService } from "./decisions.service.js";

/**
 * Stage 3.11.8 evidence & rationale intelligence: stance/kind
 * evidence CRUD over `decision_evidence`, plus a provenance trace
 * assembling the decision DTO, structured-rationale completeness,
 * evidence, revision history, and linked entities.
 */

type EvidenceRow = {
  id: string;
  decisionId: string;
  kind: string;
  stance: string;
  title: string;
  summary: string | null;
  sourceUrl: string | null;
  entityId: string | null;
  createdBy: string;
  createdAt: Date;
};

function toEvidenceDto(row: EvidenceRow): DecisionEvidenceDto {
  return {
    id: row.id,
    decisionId: row.decisionId,
    kind: row.kind as DecisionEvidenceDto["kind"],
    stance: row.stance as DecisionEvidenceDto["stance"],
    title: row.title,
    summary: row.summary,
    sourceUrl: row.sourceUrl,
    entityId: row.entityId,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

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
      entity: "decision",
      entityId,
      workspaceId,
      actorId,
      metadata: JSON.stringify(metadata),
    },
  });
}

@Injectable()
export class DecisionsEvidenceService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(DecisionsService) private readonly decisions: DecisionsService,
  ) {}

  private async loadDecision(decisionId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    if (!row || row.type !== "DECISION") {
      throw new NotFoundException("Decision not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify decision evidence");
    return { row, project };
  }

  private async assertEntityInProject(entityId: string | null | undefined, projectId: string) {
    if (entityId === undefined || entityId === null) return;
    const entity = await prisma.productEntity.findUnique({
      where: { id: entityId },
      select: { projectId: true },
    });
    if (!entity || entity.projectId !== projectId) {
      throw new BadRequestException("entityId must belong to the same project");
    }
  }

  async createEvidence(
    userId: string,
    decisionId: string,
    input: CreateDecisionEvidenceInput,
  ): Promise<DecisionEvidenceDto> {
    const { row, project } = await this.loadDecision(decisionId, userId, true);
    await this.assertEntityInProject(input.entityId, project.id);
    const created = await prisma.decisionEvidence.create({
      data: {
        decisionId: row.id,
        projectId: project.id,
        kind: input.kind,
        stance: input.stance ?? "CONTEXT",
        title: input.title,
        summary: input.summary ?? null,
        sourceUrl: input.sourceUrl ?? null,
        entityId: input.entityId ?? null,
        createdBy: userId,
      },
    });
    await writeAudit(userId, "decision.evidence_added", row.id, project.workspaceId, {
      evidenceId: created.id,
      kind: created.kind,
      stance: created.stance,
    });
    return toEvidenceDto(created);
  }

  async listEvidence(userId: string, decisionId: string): Promise<DecisionEvidenceDto[]> {
    const { row } = await this.loadDecision(decisionId, userId, false);
    const rows = await prisma.decisionEvidence.findMany({
      where: { decisionId: row.id },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map(toEvidenceDto);
  }

  async updateEvidence(
    userId: string,
    decisionId: string,
    evidenceId: string,
    input: UpdateDecisionEvidenceInput,
  ): Promise<DecisionEvidenceDto> {
    const { row, project } = await this.loadDecision(decisionId, userId, true);
    const existing = await prisma.decisionEvidence.findUnique({ where: { id: evidenceId } });
    if (!existing || existing.decisionId !== row.id) {
      throw new NotFoundException("Evidence not found");
    }
    await this.assertEntityInProject(input.entityId, project.id);
    const data: Record<string, unknown> = {};
    if (input.kind !== undefined) data.kind = input.kind;
    if (input.stance !== undefined) data.stance = input.stance;
    if (input.title !== undefined) data.title = input.title;
    if (input.summary !== undefined) data.summary = input.summary;
    if (input.sourceUrl !== undefined) data.sourceUrl = input.sourceUrl;
    if (input.entityId !== undefined) data.entityId = input.entityId;
    const updated = await prisma.decisionEvidence.update({
      where: { id: evidenceId },
      data,
    });
    await writeAudit(userId, "decision.evidence_updated", row.id, project.workspaceId, {
      evidenceId,
    });
    return toEvidenceDto(updated);
  }

  async removeEvidence(
    userId: string,
    decisionId: string,
    evidenceId: string,
  ): Promise<{ deleted: true }> {
    const { row, project } = await this.loadDecision(decisionId, userId, true);
    const existing = await prisma.decisionEvidence.findUnique({ where: { id: evidenceId } });
    if (!existing || existing.decisionId !== row.id) {
      throw new NotFoundException("Evidence not found");
    }
    await prisma.decisionEvidence.delete({ where: { id: evidenceId } });
    await writeAudit(userId, "decision.evidence_removed", row.id, project.workspaceId, {
      evidenceId,
    });
    return { deleted: true };
  }

  async provenance(userId: string, decisionId: string): Promise<DecisionProvenance> {
    const [decision, evidence, revisions] = await Promise.all([
      this.decisions.getDecision(userId, decisionId),
      this.listEvidence(userId, decisionId),
      this.decisions.getDecisionHistory(userId, decisionId),
    ]);

    const links = await prisma.relationship.findMany({
      where: { OR: [{ sourceId: decisionId }, { targetId: decisionId }] },
      select: { sourceId: true, targetId: true },
      take: 50,
    });
    const linkedIds = [...new Set(links.flatMap((l) => [l.sourceId, l.targetId]))].filter(
      (id) => id !== decisionId,
    );
    const linkedEntities =
      linkedIds.length > 0
        ? await prisma.productEntity.findMany({
            where: { id: { in: linkedIds } },
            select: { id: true, title: true, type: true },
            take: 50,
          })
        : [];

    const sections = {
      problem: Boolean(decision.rationaleSections?.problem?.trim()),
      alternativesConsidered: decision.alternatives.length > 0,
      whySelected: Boolean(
        decision.rationaleSections?.whySelected?.trim() || decision.rationale.trim(),
      ),
      evidence: evidence.length > 0,
      uncertainty: Boolean(decision.rationaleSections?.uncertainty?.trim()),
      reconsiderationTriggers: Boolean(
        decision.rationaleSections?.reconsiderationTriggers &&
        decision.rationaleSections.reconsiderationTriggers.length > 0,
      ),
    };
    const missingSections = (Object.entries(sections) as Array<[keyof typeof sections, boolean]>)
      .filter(([, present]) => !present)
      .map(([key]) => key);
    const completeness: RationaleCompleteness = {
      sections,
      completeCount: 6 - missingSections.length,
      totalSections: 6,
      missingSections,
    };

    return { decision, rationaleCompleteness: completeness, evidence, revisions, linkedEntities };
  }
}
