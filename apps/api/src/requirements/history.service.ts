import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  RequirementFieldDiff,
  RequirementLifecycle,
  RequirementRevisionDetail,
  RequirementRevisionDiff,
  RequirementRevisionSummary,
  RequirementSnapshot,
  RestoreRevisionInput,
  UpdateRequirementInput,
} from "@onesource/shared";
import {
  legacyLifecycle,
  snapshotOf,
  toRequirementDto,
  type RequirementEntityRow,
} from "./requirements.mappers.js";
import { RequirementsService } from "./requirements.service.js";

// Stage 3.8.16: immutable revision history. Every update already appends a
// RequirementRevision snapshot; this service reads them back (list/detail/
// field diff) and restores copy-forward — restoring creates a NEW revision,
// it never rewrites history.

const LIFECYCLES: RequirementLifecycle[] = [
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SUPERSEDED",
  "ARCHIVED",
];

type RevisionRow = {
  id: string;
  entityId: string;
  version: number;
  snapshotJson: string;
  changeReason: string | null;
  createdById: string;
  createdAt: Date;
};

function snapshotOfRow(row: RevisionRow): RequirementSnapshot {
  let parsed: { title?: unknown; status?: unknown; payload?: Record<string, unknown> } = {};
  try {
    parsed = JSON.parse(row.snapshotJson) as typeof parsed;
  } catch {
    parsed = {};
  }
  const payload =
    parsed.payload !== null && typeof parsed.payload === "object" && !Array.isArray(parsed.payload)
      ? parsed.payload
      : {};
  const status =
    parsed.status === "ACTIVE" || parsed.status === "ARCHIVED" ? parsed.status : "DRAFT";
  const lc = payload.lifecycle;
  return {
    title: typeof parsed.title === "string" ? parsed.title : "",
    entityStatus: status,
    lifecycle:
      typeof lc === "string" && (LIFECYCLES as string[]).includes(lc)
        ? (lc as RequirementLifecycle)
        : legacyLifecycle(status),
    payload,
  };
}

function flatten(snap: RequirementSnapshot): Record<string, unknown> {
  return { title: snap.title, ...snap.payload };
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

@Injectable()
export class HistoryService {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  private async loadRevision(entityId: string, version: number): Promise<RevisionRow> {
    const row = await prisma.requirementRevision.findUnique({
      where: { entityId_version: { entityId, version } },
    });
    if (!row) throw new NotFoundException(`Revision v${version} not found`);
    return row;
  }

  async listRevisions(userId: string, entityId: string): Promise<RequirementRevisionSummary[]> {
    await this.requirements.getRequirement(userId, entityId);
    const rows = await prisma.requirementRevision.findMany({
      where: { entityId },
      orderBy: { version: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      requirementId: r.entityId,
      version: r.version,
      changeReason: r.changeReason,
      createdById: r.createdById,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async getRevision(
    userId: string,
    entityId: string,
    version: number,
  ): Promise<RequirementRevisionDetail> {
    await this.requirements.getRequirement(userId, entityId);
    const row = await this.loadRevision(entityId, version);
    return {
      id: row.id,
      requirementId: row.entityId,
      version: row.version,
      changeReason: row.changeReason,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
      snapshot: snapshotOfRow(row),
    };
  }

  /** Field-level diff between two revisions (toVersion omitted = current). */
  async diffRevisions(
    userId: string,
    entityId: string,
    fromVersion: number,
    toVersion?: number,
  ): Promise<RequirementRevisionDiff> {
    const current = await this.requirements.getRequirement(userId, entityId);
    const fromRow = await this.loadRevision(entityId, fromVersion);
    let toSnap: RequirementSnapshot;
    let resolvedTo = toVersion ?? current.version;
    if (toVersion !== undefined) {
      toSnap = snapshotOfRow(await this.loadRevision(entityId, toVersion));
    } else {
      const row = (await prisma.productEntity.findUnique({
        where: { id: entityId },
      })) as unknown as RequirementEntityRow;
      const dto = toRequirementDto(row);
      resolvedTo = dto.version;
      toSnap = snapshotOfRow({
        id: "",
        entityId,
        version: dto.version,
        snapshotJson: JSON.stringify(snapshotOf(row)),
        changeReason: null,
        createdById: dto.updatedBy,
        createdAt: new Date(),
      });
    }
    const a = flatten(snapshotOfRow(fromRow));
    const b = flatten(toSnap);
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    const changes: RequirementFieldDiff[] = [];
    for (const k of keys) {
      const before = k in a ? a[k] : null;
      const after = k in b ? b[k] : null;
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        changes.push({ field: k, before, after });
      }
    }
    return { requirementId: entityId, fromVersion, toVersion: resolvedTo, changes };
  }

  /**
   * Copy-forward restore: applies the snapshot's editable fields as a NEW
   * revision at the current version+1. Lifecycle is preserved (except
   * ARCHIVED → DRAFT, the only legal escape), parent is revalidated by the
   * update path, and the approval gate still applies to the merged state.
   */
  async restoreRevision(
    userId: string,
    entityId: string,
    version: number,
    input: RestoreRevisionInput,
  ) {
    const current = await this.requirements.getRequirement(userId, entityId);
    const snap = snapshotOfRow(await this.loadRevision(entityId, version));
    const p = snap.payload;
    const criteriaRaw = p.acceptanceCriteria;
    const acceptanceCriteria = Array.isArray(criteriaRaw)
      ? criteriaRaw.filter(
          (c): c is NonNullable<UpdateRequirementInput["acceptanceCriteria"]>[number] =>
            c !== null &&
            typeof c === "object" &&
            typeof (c as { id?: unknown }).id === "string" &&
            typeof (c as { text?: unknown }).text === "string" &&
            ((c as { format?: unknown }).format === "GIVEN_WHEN_THEN" ||
              (c as { format?: unknown }).format === "CHECKLIST"),
        )
      : undefined;
    const openQ = Array.isArray(p.openQuestions)
      ? p.openQuestions.filter((q): q is string => typeof q === "string")
      : undefined;
    const patch: Omit<UpdateRequirementInput, "expectedVersion"> = {
      title: snap.title || undefined,
      description: str(p.statement),
      ...(typeof p.reqType === "string" ? { reqType: p.reqType as never } : {}),
      ...(typeof p.priority === "string" || p.priority === null
        ? { priority: p.priority as never }
        : {}),
      ...(typeof p.scope === "string" ? { scope: p.scope as never } : {}),
      ...(typeof p.parentId === "string" || p.parentId === null
        ? { parentId: p.parentId as string | null }
        : {}),
      ...(typeof p.rationale === "string" || p.rationale === null
        ? { rationale: p.rationale as string | null }
        : {}),
      ...(typeof p.businessObjective === "string" || p.businessObjective === null
        ? { businessObjective: p.businessObjective as string | null }
        : {}),
      ...(typeof p.targetUser === "string" || p.targetUser === null
        ? { targetUser: p.targetUser as string | null }
        : {}),
      ...(typeof p.ownerId === "string" || p.ownerId === null
        ? { ownerId: p.ownerId as string | null }
        : {}),
      ...(typeof p.assignedReviewerId === "string" || p.assignedReviewerId === null
        ? { assignedReviewerId: p.assignedReviewerId as string | null }
        : {}),
      ...(typeof p.releaseTarget === "string" || p.releaseTarget === null
        ? { releaseTarget: p.releaseTarget as string | null }
        : {}),
      ...(typeof p.riskLevel === "string" || p.riskLevel === null
        ? { riskLevel: p.riskLevel as never }
        : {}),
      ...(typeof p.verificationMethod === "string" || p.verificationMethod === null
        ? { verificationMethod: p.verificationMethod as never }
        : {}),
      ...(openQ !== undefined ? { openQuestions: openQ } : {}),
      ...(typeof p.origin === "string" ? { origin: p.origin as never } : {}),
      ...(typeof p.criteriaException === "boolean"
        ? { criteriaException: p.criteriaException }
        : {}),
      ...(acceptanceCriteria !== undefined ? { acceptanceCriteria } : {}),
      ...(p.prioritization !== null &&
      typeof p.prioritization === "object" &&
      !Array.isArray(p.prioritization)
        ? {
            prioritization:
              (p.prioritization as { score?: unknown }).score === undefined
                ? (p.prioritization as never)
                : (() => {
                    const copy = { ...(p.prioritization as Record<string, unknown>) };
                    delete copy.score;
                    return copy as never;
                  })(),
          }
        : {}),
      ...(current.lifecycle === "ARCHIVED" ? { lifecycle: "DRAFT" as const } : {}),
    };
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException("Snapshot has no restorable fields.");
    }
    return this.requirements.updateRequirement(userId, entityId, {
      ...patch,
      changeReason: input.changeReason ?? `Restored from version ${version} (copy-forward)`,
      expectedVersion: current.version,
    });
  }
}
