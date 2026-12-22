import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  IDEA_STATUS_TRANSITIONS,
  IDEATION_EVENT,
  type ActivityItem,
  type Concept,
  type ConceptDecision,
  type CreateDecisionInput,
  type Idea,
  type RevisionDiffItem,
  type RevisionSummary,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  toActivityDto,
  toConceptDto,
  toDecisionDto,
  toIdeaDto,
  toRevisionSummaryDto,
} from "./ideation.mappers.js";
import { IdeationService } from "./ideation.service.js";

async function writeAudit(
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  workspaceId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await prisma.auditEvent.create({
    data: { action, entity, entityId, workspaceId, actorId, metadata: JSON.stringify(metadata) },
  });
}

function parseSnapshot(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed !== null && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function pretty(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Stage 3.7.17: evolution & decision history. Revisions are immutable
 * snapshots; restore is copy-forward (a new version carrying the old
 * content, never a rewrite). Decisions are human records with rationale —
 * SELECTED/REJECTED also move the concept's status.
 */
@Injectable()
export class HistoryService {
  constructor(
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(IdeationService) private readonly revisions: IdeationService,
  ) {}

  private async loadIdea(userId: string, ideaId: string, write: boolean) {
    const idea = await prisma.idea.findUnique({ where: { id: ideaId } });
    if (!idea) throw new NotFoundException("Idea not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, idea.projectId);
    if (write) this.authz.assertRole(role, "member", "modify ideas");
    return { idea, project };
  }

  private async loadConcept(userId: string, conceptId: string, write: boolean) {
    const row = await prisma.concept.findUnique({ where: { id: conceptId } });
    if (!row) throw new NotFoundException("Concept not found");
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify concepts");
    return { row, project };
  }

  async listRevisions(
    userId: string,
    subjectKind: "IDEA" | "CONCEPT",
    subjectId: string,
  ): Promise<RevisionSummary[]> {
    if (subjectKind === "IDEA") await this.loadIdea(userId, subjectId, false);
    else await this.loadConcept(userId, subjectId, false);
    const rows = await prisma.ideationRevision.findMany({
      where: { subjectKind, subjectId },
      orderBy: { version: "desc" },
      take: 100,
    });
    return rows.map((r) => toRevisionSummaryDto(r as never));
  }

  private async loadRevision(
    userId: string,
    subjectKind: "IDEA" | "CONCEPT",
    subjectId: string,
    version: number,
  ) {
    if (subjectKind === "IDEA") await this.loadIdea(userId, subjectId, false);
    else await this.loadConcept(userId, subjectId, false);
    const row = await prisma.ideationRevision.findFirst({
      where: { subjectKind, subjectId, version },
    });
    if (!row) throw new NotFoundException("Revision not found");
    return row;
  }

  async getRevision(
    userId: string,
    subjectKind: "IDEA" | "CONCEPT",
    subjectId: string,
    version: number,
  ): Promise<{ summary: RevisionSummary; snapshot: Record<string, unknown> }> {
    const row = await this.loadRevision(userId, subjectKind, subjectId, version);
    return { summary: toRevisionSummaryDto(row as never), snapshot: parseSnapshot(row.snapshot) };
  }

  /** Field-level diff between two snapshots (deterministic string compare per top-level field). */
  async diffRevisions(
    userId: string,
    subjectKind: "IDEA" | "CONCEPT",
    subjectId: string,
    fromVersion: number,
    toVersion: number,
  ): Promise<RevisionDiffItem[]> {
    const [a, b] = await Promise.all([
      this.loadRevision(userId, subjectKind, subjectId, fromVersion),
      this.loadRevision(userId, subjectKind, subjectId, toVersion),
    ]);
    const from = parseSnapshot(a.snapshot);
    const to = parseSnapshot(b.snapshot);
    const fields = new Set([...Object.keys(from), ...Object.keys(to)]);
    const diff: RevisionDiffItem[] = [];
    for (const field of fields) {
      if (field === "version" || field === "updatedAt") continue;
      const fromValue = pretty(from[field]);
      const toValue = pretty(to[field]);
      if (fromValue !== toValue) diff.push({ field, from: fromValue, to: toValue });
    }
    return diff;
  }

  /** Copy-forward restore: apply an old snapshot's editable fields as a new version. */
  async restoreIdeaRevision(userId: string, ideaId: string, version: number): Promise<Idea> {
    const { idea, project } = await this.loadIdea(userId, ideaId, true);
    const row = await this.loadRevision(userId, "IDEA", ideaId, version);
    const snap = parseSnapshot(row.snapshot) as Partial<Idea>;
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const updated = await prisma.idea.update({
      where: { id: idea.id },
      data: {
        title: str(snap.title) ?? idea.title,
        rawDescription: str(snap.rawDescription) ?? idea.rawDescription,
        problemArea: snap.problemArea === null ? null : (str(snap.problemArea) ?? idea.problemArea),
        targetAudience:
          snap.targetAudience === null ? null : (str(snap.targetAudience) ?? idea.targetAudience),
        constraints: JSON.stringify(snap.constraints ?? []),
        clarifications: JSON.stringify(snap.clarifications ?? []),
        version: { increment: 1 },
      },
    });
    const dto = toIdeaDto(updated as never);
    await this.revisions.recordRevision("IDEA", idea.id, idea.id, updated.version, dto, userId);
    await writeAudit(userId, "idea.restored", "idea", idea.id, project.workspaceId, {
      fromVersion: version,
    });
    return dto;
  }

  async restoreConceptRevision(
    userId: string,
    conceptId: string,
    version: number,
  ): Promise<Concept> {
    const { row, project } = await this.loadConcept(userId, conceptId, true);
    const rev = await this.loadRevision(userId, "CONCEPT", conceptId, version);
    const snap = parseSnapshot(rev.snapshot) as Partial<Concept>;
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    const updated = await prisma.concept.update({
      where: { id: row.id },
      data: {
        title: str(snap.title) ?? row.title,
        problem: str(snap.problem) ?? row.problem,
        targetUsers: str(snap.targetUsers) ?? row.targetUsers,
        solution: str(snap.solution) ?? row.solution,
        valueProposition: str(snap.valueProposition) ?? row.valueProposition,
        capabilities: JSON.stringify(snap.capabilities ?? []),
        differentiation: str(snap.differentiation) ?? row.differentiation,
        evidence: JSON.stringify(snap.evidence ?? []),
        risks: JSON.stringify(snap.risks ?? []),
        openQuestions: JSON.stringify(snap.openQuestions ?? []),
        version: { increment: 1 },
      },
    });
    const dto = toConceptDto(updated as never);
    await this.revisions.recordRevision(
      "CONCEPT",
      row.id,
      row.ideaId,
      updated.version,
      dto,
      userId,
    );
    await writeAudit(userId, "concept.restored", "concept", row.id, project.workspaceId, {
      fromVersion: version,
    });
    return dto;
  }

  // ── Decisions ────────────────────────────────────────────────────────────

  async createDecision(
    userId: string,
    conceptId: string,
    input: CreateDecisionInput,
  ): Promise<ConceptDecision> {
    const { row, project } = await this.loadConcept(userId, conceptId, true);
    const decision = await prisma.conceptDecision.create({
      data: {
        conceptId: row.id,
        ideaId: row.ideaId,
        outcome: input.outcome,
        rationale: input.rationale,
        decidedById: userId,
      },
    });
    await writeAudit(
      userId,
      "decision.recorded",
      "concept_decision",
      decision.id,
      project.workspaceId,
      {
        conceptId: row.id,
        outcome: input.outcome,
      },
    );
    if (input.outcome === "SELECTED" || input.outcome === "REJECTED") {
      const updated = await prisma.concept.update({
        where: { id: row.id },
        data: { status: input.outcome, version: { increment: 1 } },
      });
      const dto = toConceptDto(updated as never);
      await this.revisions.recordRevision(
        "CONCEPT",
        row.id,
        row.ideaId,
        updated.version,
        dto,
        userId,
      );
      await writeAudit(
        userId,
        IDEATION_EVENT.conceptSelected,
        "concept",
        row.id,
        project.workspaceId,
        { outcome: input.outcome, decisionId: decision.id },
      );
      // Best-effort idea sync when the transition is legal from its current status.
      const idea = await prisma.idea.findUnique({ where: { id: row.ideaId } });
      if (idea) {
        const allowed =
          IDEA_STATUS_TRANSITIONS[idea.status as keyof typeof IDEA_STATUS_TRANSITIONS] ?? [];
        if (allowed.includes(input.outcome)) {
          await prisma.idea.update({
            where: { id: idea.id },
            data: { status: input.outcome, version: { increment: 1 } },
          });
        }
      }
    }
    return toDecisionDto(decision as never);
  }

  async listDecisions(userId: string, conceptId: string): Promise<ConceptDecision[]> {
    await this.loadConcept(userId, conceptId, false);
    const rows = await prisma.conceptDecision.findMany({
      where: { conceptId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => toDecisionDto(r as never));
  }

  async listIdeaDecisions(userId: string, ideaId: string): Promise<ConceptDecision[]> {
    await this.loadIdea(userId, ideaId, false);
    const rows = await prisma.conceptDecision.findMany({
      where: { ideaId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => toDecisionDto(r as never));
  }

  // ── Activity (3.7.18) ────────────────────────────────────────────────────

  async activity(userId: string, ideaId: string): Promise<ActivityItem[]> {
    const { idea, project } = await this.loadIdea(userId, ideaId, false);
    const concepts = await prisma.concept.findMany({
      where: { ideaId: idea.id },
      select: { id: true },
    });
    const entityIds = [idea.id, ...concepts.map((c) => c.id)];
    const rows = await prisma.auditEvent.findMany({
      where: { workspaceId: project.workspaceId, entityId: { in: entityIds } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map((r) => toActivityDto(r as never));
  }
}
