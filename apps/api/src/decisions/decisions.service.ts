import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  DECISION_EVENTS,
  parseEntityPayload,
  type CreateDecisionRecordInput,
  type DecisionDto,
  type DecisionListQuery,
  type DecisionRevisionDto,
  type UpdateDecisionRecordInput,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";
import {
  parsePayload,
  snapshotOf,
  toDecisionDto,
  type DecisionEntityRow,
  type DecisionSupersession,
} from "./decisions.mappers.js";

/**
 * Stage 3.11.2: hybrid decision domain service. DECISION rows stay
 * canonical; every create/update writes a DecisionRevision and an
 * audit event; writes are optimistic-version-checked. Lifecycle
 * governance (transitions/approvals) arrives in 3.11.11 on top of
 * this CRUD core.
 */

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

function setOrDelete(obj: Record<string, unknown>, key: string, val: unknown): void {
  if (val === undefined) return;
  if (val === null) delete obj[key];
  else obj[key] = val;
}

@Injectable()
export class DecisionsService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  private async loadDecisionRow(decisionId: string, userId: string, write: boolean) {
    const row = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    if (!row || row.type !== "DECISION") {
      throw new NotFoundException("Decision not found");
    }
    const { project, role } = await this.authz.assertProjectAccess(userId, row.projectId);
    if (write) this.authz.assertRole(role, "member", "modify decisions");
    return { row: row as unknown as DecisionEntityRow, project, role };
  }

  /** DEC-001 sequencing per project (max-scan; SQLite single-writer v1). */
  private async nextDecisionKey(projectId: string): Promise<string> {
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION" },
      select: { payloadJson: true },
    });
    let max = 0;
    for (const r of rows) {
      const key = parsePayload(r.payloadJson).decisionKey;
      const m = typeof key === "string" ? /^DEC-(\d+)$/.exec(key) : null;
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `DEC-${String(max + 1).padStart(3, "0")}`;
  }

  private async evidenceCounts(projectId: string): Promise<Map<string, number>> {
    const grouped = await prisma.decisionEvidence.groupBy({
      by: ["decisionId"],
      where: { projectId },
      _count: { _all: true },
    });
    return new Map(grouped.map((g) => [g.decisionId, g._count._all]));
  }

  async createDecision(
    userId: string,
    projectId: string,
    input: CreateDecisionRecordInput,
  ): Promise<DecisionDto> {
    const { project, role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", "create decisions");
    if (project.status === "ARCHIVED") {
      throw new ConflictException(
        "This project is archived. Restore it before creating decisions.",
      );
    }
    const base: Record<string, unknown> = {
      question: input.question?.trim() || input.title,
      choice: input.choice?.trim() || input.title,
      decisionKey: await this.nextDecisionKey(projectId),
      lifecycleStatus: "DRAFT",
    };
    setOrDelete(base, "description", input.description);
    setOrDelete(base, "category", input.category);
    setOrDelete(base, "rationale", input.rationale);
    setOrDelete(base, "rationaleSections", input.rationaleSections);
    setOrDelete(base, "assumptions", input.assumptions);
    setOrDelete(base, "alternatives", input.alternatives);
    setOrDelete(base, "selectedAlternativeId", input.selectedAlternativeId);
    setOrDelete(base, "ownerId", input.ownerId);
    setOrDelete(base, "reviewerId", input.reviewerId);
    setOrDelete(base, "reviewConditions", input.reviewConditions);
    setOrDelete(base, "reviewDueAt", input.reviewDueAt);
    setOrDelete(base, "captureSource", input.captureSource);
    setOrDelete(base, "captureClassification", input.captureClassification);
    setOrDelete(base, "captureSourceRef", input.captureSourceRef);
    const payload = parseEntityPayload("DECISION", base);
    const row = await prisma.productEntity.create({
      data: {
        workspaceId: project.workspaceId,
        projectId,
        type: "DECISION",
        title: input.title,
        status: "ACTIVE",
        payloadJson: JSON.stringify(payload),
        createdBy: userId,
        updatedBy: userId,
      },
    });
    await prisma.decisionRevision.create({
      data: {
        decisionId: row.id,
        projectId,
        version: row.version,
        snapshotJson: JSON.stringify(snapshotOf(row as unknown as DecisionEntityRow)),
        changeReason: "created",
        actorId: userId,
      },
    });
    await writeAudit(userId, DECISION_EVENTS[0], row.id, project.workspaceId, {
      decisionKey: base.decisionKey,
    });
    return toDecisionDto(row as unknown as DecisionEntityRow, 0);
  }

  async getDecision(userId: string, decisionId: string): Promise<DecisionDto> {
    const { row } = await this.loadDecisionRow(decisionId, userId, false);
    const count = await prisma.decisionEvidence.count({ where: { decisionId } });
    const maps = await this.supersessionMaps([row.id]);
    return toDecisionDto(row, count, maps.get(row.id));
  }

  /**
   * SUPERSEDES edges among the given decisions (source supersedes target).
   * Fills supersededBy (incoming) + supersedes (outgoing) per decision.
   */
  private async supersessionMaps(ids: string[]): Promise<Map<string, DecisionSupersession>> {
    const out = new Map<string, DecisionSupersession>(
      ids.map((id) => [id, { supersededById: null, supersedesIds: [] }]),
    );
    if (ids.length === 0) return out;
    const edges = await prisma.relationship.findMany({
      where: {
        type: "SUPERSEDES",
        OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }],
      },
      select: { sourceId: true, targetId: true },
      take: 2000,
    });
    const ensure = (id: string): DecisionSupersession => {
      let entry = out.get(id);
      if (!entry) {
        entry = { supersededById: null, supersedesIds: [] };
        out.set(id, entry);
      }
      return entry;
    };
    for (const edge of edges) {
      ensure(edge.sourceId).supersedesIds.push(edge.targetId);
      ensure(edge.targetId).supersededById = edge.sourceId;
    }
    return out;
  }

  async listDecisions(
    userId: string,
    projectId: string,
    query: DecisionListQuery,
  ): Promise<DecisionDto[]> {
    await this.authz.assertProjectAccess(userId, projectId);
    const rows = await prisma.productEntity.findMany({
      where: { projectId, type: "DECISION" },
      orderBy: { createdAt: query.order ?? "asc" },
      take: 1000,
    });
    const counts = await this.evidenceCounts(projectId);
    const needle = query.search?.toLowerCase();
    const entityRows = rows as unknown as DecisionEntityRow[];
    const maps = await this.supersessionMaps(entityRows.map((r) => r.id));
    return entityRows
      .map((r) => toDecisionDto(r, counts.get(r.id) ?? 0, maps.get(r.id)))
      .filter((d) => {
        if (query.status && d.status !== query.status) return false;
        if (query.category && d.category !== query.category) return false;
        if (query.ownerId && d.ownerId !== query.ownerId) return false;
        if (
          query.authoritativeOnly === "true" &&
          !(d.status === "APPROVED" && d.supersededByDecisionId === null)
        ) {
          return false;
        }
        if (
          needle &&
          ![d.title, d.question, d.choice, d.decisionKey ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(needle)
        ) {
          return false;
        }
        return true;
      });
  }

  async updateDecision(
    userId: string,
    decisionId: string,
    input: UpdateDecisionRecordInput,
  ): Promise<DecisionDto> {
    const { row, project } = await this.loadDecisionRow(decisionId, userId, true);
    if (project.status === "ARCHIVED") {
      throw new ConflictException("This project is archived. Restore it before editing decisions.");
    }
    // Stage 3.11.11: an APPROVED decision cannot be silently rewritten.
    // Material fields (title/question/choice/category/description/
    // selectedAlternativeId) are frozen once approved; changes must go
    // through supersession or a new decision. Non-material edits
    // (rationale, assumptions, review dates, owner/reviewer) stay allowed.
    if (toDecisionDto(row).status === "APPROVED") {
      const current = parsePayload(row.payloadJson);
      const material = [
        input.title !== undefined && input.title !== row.title,
        Boolean(input.question) && input.question !== current.question,
        Boolean(input.choice) && input.choice !== current.choice,
        input.category !== undefined && input.category !== current.category,
        input.description !== undefined && input.description !== current.description,
        input.selectedAlternativeId !== undefined &&
          input.selectedAlternativeId !== current.selectedAlternativeId,
      ];
      if (material.some(Boolean)) {
        throw new ConflictException(
          "This decision is APPROVED and cannot be materially rewritten. Create a superseding decision instead.",
        );
      }
    }
    const next: Record<string, unknown> = { ...parsePayload(row.payloadJson) };
    // question/choice are required by the payload schema: null means keep.
    if (input.question) next.question = input.question;
    if (input.choice) next.choice = input.choice;
    setOrDelete(next, "description", input.description);
    setOrDelete(next, "category", input.category);
    setOrDelete(next, "rationale", input.rationale);
    setOrDelete(next, "rationaleSections", input.rationaleSections);
    setOrDelete(next, "assumptions", input.assumptions);
    setOrDelete(next, "alternatives", input.alternatives);
    setOrDelete(next, "selectedAlternativeId", input.selectedAlternativeId);
    setOrDelete(next, "ownerId", input.ownerId);
    setOrDelete(next, "reviewerId", input.reviewerId);
    setOrDelete(next, "reviewConditions", input.reviewConditions);
    setOrDelete(next, "reviewDueAt", input.reviewDueAt);
    const payload = parseEntityPayload("DECISION", next);
    const result = await prisma.productEntity.updateMany({
      where: { id: decisionId, version: input.expectedVersion },
      data: {
        title: input.title ?? row.title,
        payloadJson: JSON.stringify(payload),
        updatedBy: userId,
        version: { increment: 1 },
      },
    });
    if (result.count === 0) {
      throw new ConflictException(
        "Decision was modified by someone else. Reload it and try again.",
      );
    }
    const updated = await prisma.productEntity.findUnique({ where: { id: decisionId } });
    const updatedRow = updated as unknown as DecisionEntityRow;
    await prisma.decisionRevision.create({
      data: {
        decisionId,
        projectId: row.projectId,
        version: input.expectedVersion + 1,
        snapshotJson: JSON.stringify(snapshotOf(updatedRow)),
        changeReason: "updated",
        actorId: userId,
      },
    });
    await writeAudit(userId, DECISION_EVENTS[6], decisionId, project.workspaceId, {
      fromVersion: input.expectedVersion,
      toVersion: input.expectedVersion + 1,
    });
    const count = await prisma.decisionEvidence.count({ where: { decisionId } });
    return toDecisionDto(updatedRow, count);
  }

  async getDecisionHistory(userId: string, decisionId: string): Promise<DecisionRevisionDto[]> {
    await this.loadDecisionRow(decisionId, userId, false);
    const rows = await prisma.decisionRevision.findMany({
      where: { decisionId },
      orderBy: { version: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      decisionId: r.decisionId,
      version: r.version,
      snapshot: parsePayload(r.snapshotJson),
      changeReason: r.changeReason,
      actorId: r.actorId,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
