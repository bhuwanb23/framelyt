import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import type {
  EntityStatus,
  GraphEdgeDto,
  GraphEntityTimeline,
  GraphFreshness,
  GraphHistoryResult,
  GraphNodeDto,
  GraphProjection,
  GraphTimelineField,
  ProductEntityType,
  RelationshipType,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Graph history (3.12.17): hybrid as-of reconstruction.
 *
 * Audit finding: no outbox events are emitted for product-entity or
 * relationship mutations (EventsService.emit is only called by the artifacts
 * store), so outbox replay has nothing to replay for the graph. The replay
 * source is ChangeRecord: ProductBrainService and RelationshipsService write
 * a field-diff record (before/after) on every update/archive/create/delete.
 * Reconstruction starts from current rows and undoes every record newer than
 * the as-of time, over a createdAt/archivedAt baseline. Payloads are
 * best-effort (diff paths only) and deleted relationships lose their
 * verificationStatus — both flagged in completeness metadata.
 */

export interface HistoryEntityRow {
  id: string;
  type: string;
  title: string;
  status: string;
  payloadJson: string;
  version: number;
  createdAt: Date;
  archivedAt: Date | null;
  evidenceCount: number;
}

export interface HistoryRelationshipRow {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
  verificationStatus: string;
  createdAt: Date;
}

export interface HistoryChangeRecord {
  subject: string;
  subjectId: string;
  createdAt: Date;
  fieldsJson: string;
}

interface FieldDiff {
  path: string;
  before: unknown;
  after: unknown;
}

function parseFields(json: string): FieldDiff[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is FieldDiff =>
        typeof f === "object" && f !== null && typeof (f as { path?: unknown }).path === "string",
    );
  } catch {
    return [];
  }
}

function parsePayload(json: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(json) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Set (or delete when value is null) a dotted path on a payload clone. */
function setPayloadPath(payload: Record<string, unknown>, path: string[], value: unknown): void {
  if (path.length === 0) return;
  let cursor: Record<string, unknown> = payload;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]!;
    const next = cursor[key];
    if (typeof next !== "object" || next === null || Array.isArray(next)) {
      if (value === null) return;
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  const last = path[path.length - 1]!;
  if (value === null) delete cursor[last];
  else cursor[last] = value;
}

/** Pure as-of reconstruction over plain rows + change records (unit-tested). */
export function reconstructGraphAsOf(input: {
  entities: HistoryEntityRow[];
  relationships: HistoryRelationshipRow[];
  records: HistoryChangeRecord[];
  at: Date;
  truncated?: boolean;
}): GraphHistoryResult {
  const { at } = input;
  const entityRecords = new Map<string, HistoryChangeRecord[]>();
  const relRecords = new Map<string, HistoryChangeRecord[]>();
  for (const rec of input.records) {
    const bucket = rec.subject === "ENTITY" ? entityRecords : relRecords;
    if (rec.subject !== "ENTITY" && rec.subject !== "RELATIONSHIP") continue;
    const list = bucket.get(rec.subjectId) ?? [];
    list.push(rec);
    bucket.set(rec.subjectId, list);
  }

  let payloadReplayed = false;
  const supersededEntityIds: string[] = [];
  const nodes: GraphNodeDto[] = [];
  const included = new Set<string>();

  for (const row of input.entities) {
    if (row.createdAt.getTime() > at.getTime()) continue;
    let title = row.title;
    let status = row.status;
    const payload = parsePayload(row.payloadJson);
    const future = (entityRecords.get(row.id) ?? [])
      .filter((r) => r.createdAt.getTime() > at.getTime())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    for (const rec of future) {
      const fields = parseFields(rec.fieldsJson);
      for (let i = fields.length - 1; i >= 0; i--) {
        const f = fields[i]!;
        if (f.path === "title" && typeof f.before === "string") {
          title = f.before;
        } else if (f.path === "status" && typeof f.before === "string") {
          status = f.before;
        } else if (f.path.startsWith("payload.")) {
          payloadReplayed = true;
          setPayloadPath(payload, f.path.slice("payload.".length).split("."), f.before);
        }
      }
    }
    const archivedLater = row.archivedAt !== null && row.archivedAt.getTime() > at.getTime();
    const superseded =
      future.length > 0 || archivedLater || title !== row.title || status !== row.status;
    if (superseded) supersededEntityIds.push(row.id);
    included.add(row.id);
    nodes.push({
      id: row.id,
      kind: row.type as ProductEntityType,
      title,
      status: status as EntityStatus,
      depth: 0,
      stale: status === "DRAFT",
      evidenceCount: row.evidenceCount,
      historical: true,
      ...(superseded ? { superseded: true } : {}),
    });
  }

  const edges: GraphEdgeDto[] = [];
  let relationshipsExact = true;
  const liveRelIds = new Set(input.relationships.map((r) => r.id));
  for (const rel of input.relationships) {
    if (rel.createdAt.getTime() > at.getTime()) continue;
    if (!included.has(rel.sourceId) || !included.has(rel.targetId)) continue;
    const changedLater = (relRecords.get(rel.id) ?? []).some(
      (r) => r.createdAt.getTime() > at.getTime(),
    );
    edges.push({
      id: rel.id,
      sourceId: rel.sourceId,
      targetId: rel.targetId,
      type: rel.type as RelationshipType,
      provenance: "CONFIRMED",
      verificationStatus: rel.verificationStatus as GraphEdgeDto["verificationStatus"],
      historical: true,
      ...(changedLater ? { superseded: true } : {}),
    });
  }

  // Relationships deleted after `at`: reconstruct from the deletion record.
  for (const [relId, records] of relRecords) {
    if (liveRelIds.has(relId)) continue;
    const sorted = [...records].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const deletion = sorted.find((r) =>
      parseFields(r.fieldsJson).some((f) => f.path === "sourceId" && f.after === null),
    );
    if (!deletion || deletion.createdAt.getTime() <= at.getTime()) continue;
    const creation = sorted.find((r) =>
      parseFields(r.fieldsJson).some((f) => f.path === "sourceId" && f.before === null),
    );
    if (creation && creation.createdAt.getTime() > at.getTime()) continue;
    const fields = parseFields(deletion.fieldsJson);
    const pick = (path: string): string => {
      const f = fields.find((x) => x.path === path);
      return f && typeof f.before === "string" ? f.before : "";
    };
    const sourceId = pick("sourceId");
    const targetId = pick("targetId");
    const type = pick("type");
    if (!sourceId || !targetId || !type) continue;
    if (!included.has(sourceId) || !included.has(targetId)) continue;
    relationshipsExact = false;
    edges.push({
      id: relId,
      sourceId,
      targetId,
      type: type as RelationshipType,
      provenance: "CONFIRMED",
      // verificationStatus is not captured by deletion records.
      verificationStatus: "UNVERIFIED",
      historical: true,
      superseded: true,
    });
  }

  // Mirror the projection assemble() stale rule (STALE incident edge or DRAFT).
  const staleIds = new Set(
    edges.filter((e) => e.verificationStatus === "STALE").flatMap((e) => [e.sourceId, e.targetId]),
  );
  for (const node of nodes) {
    if (staleIds.has(node.id)) node.stale = true;
  }

  const notes = [
    "Reconstruction replays ChangeRecord field diffs (title/status before-values) backwards from current rows; payloads are best-effort where payload.* diffs were replayed.",
    "Deleted relationships are reconstructed from deletion records; their verificationStatus at the time is not recorded and is reported as UNVERIFIED.",
    "No outbox events are emitted for entity/relationship mutations in this codebase (artifacts store only), so ChangeRecord is the replay source.",
  ];
  if (supersededEntityIds.length === 0 && relationshipsExact) {
    notes.push("Nothing changed after the as-of time in the recorded audit trail.");
  }

  const projection: GraphProjection = {
    centerId: null,
    nodes,
    edges,
    truncated: input.truncated ?? false,
  };
  return {
    at: at.toISOString(),
    projection,
    completeness: {
      entitiesExact: !payloadReplayed,
      relationshipsExact,
      notes,
    },
    supersededEntityIds,
  };
}

const MAX_HISTORY_NODES = 1000;

@Injectable()
export class GraphHistoryService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  /**
   * 3.12.18 projection version: project-scoped ChangeRecord count
   * (ENTITY+RELATIONSHIP) + latest change timestamp. Monotonic per project;
   * any domain mutation that writes a change record advances it exactly once
   * per recorded operation (no invalidation hooks needed — the audit trail
   * IS the version source, same as history replay).
   */
  async getFreshness(userId: string, projectId: string): Promise<GraphFreshness> {
    await this.authz.assertProjectAccess(userId, projectId);
    const where = { projectId, subject: { in: ["ENTITY", "RELATIONSHIP"] } };
    const [version, latest] = await Promise.all([
      prisma.changeRecord.count({ where }),
      prisma.changeRecord.findFirst({
        where,
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);
    return {
      projectId,
      version,
      latestChangeAt: latest ? latest.createdAt.toISOString() : null,
      checkedAt: new Date().toISOString(),
    };
  }

  async getHistoryAt(
    userId: string,
    projectId: string,
    atIso: string,
  ): Promise<GraphHistoryResult> {
    await this.authz.assertProjectAccess(userId, projectId);
    const at = new Date(atIso);
    if (Number.isNaN(at.getTime())) {
      throw new BadRequestException("History requires a valid ISO timestamp in `at`.");
    }
    const entities = await prisma.productEntity.findMany({
      where: { projectId },
      select: {
        id: true,
        type: true,
        title: true,
        status: true,
        payloadJson: true,
        version: true,
        createdAt: true,
        archivedAt: true,
        _count: { select: { sourceReferences: true } },
      },
      orderBy: { createdAt: "asc" },
      take: MAX_HISTORY_NODES + 1,
    });
    const truncated = entities.length > MAX_HISTORY_NODES;
    const rows = (truncated ? entities.slice(0, MAX_HISTORY_NODES) : entities).map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      status: e.status,
      payloadJson: e.payloadJson,
      version: e.version,
      createdAt: e.createdAt,
      archivedAt: e.archivedAt,
      evidenceCount: e._count.sourceReferences,
    }));
    const ids = rows.map((r) => r.id);
    const relationships =
      ids.length > 0
        ? await prisma.relationship.findMany({
            where: { OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }] },
            select: {
              id: true,
              sourceId: true,
              targetId: true,
              type: true,
              verificationStatus: true,
              createdAt: true,
            },
          })
        : [];
    const records = await prisma.changeRecord.findMany({
      where: { projectId, subject: { in: ["ENTITY", "RELATIONSHIP"] } },
      select: { subject: true, subjectId: true, createdAt: true, fieldsJson: true },
      orderBy: { createdAt: "asc" },
    });
    return reconstructGraphAsOf({ entities: rows, relationships, records, at, truncated });
  }

  async getEntityTimeline(
    userId: string,
    projectId: string,
    entityId: string,
  ): Promise<GraphEntityTimeline> {
    await this.authz.assertProjectAccess(userId, projectId);
    const entity = await prisma.productEntity.findFirst({
      where: { id: entityId, projectId },
      select: { id: true, createdAt: true, createdBy: true },
    });
    if (!entity) throw new NotFoundException("Entity not found in this project");
    const records = await prisma.changeRecord.findMany({
      where: { projectId, subject: "ENTITY", subjectId: entityId },
      select: {
        createdAt: true,
        actorId: true,
        versionFrom: true,
        versionTo: true,
        fieldsJson: true,
        reason: true,
      },
      orderBy: { createdAt: "asc" },
    });
    return {
      entityId,
      entries: [
        {
          at: entity.createdAt.toISOString(),
          kind: "CREATED" as const,
          actorId: entity.createdBy,
          versionFrom: null,
          versionTo: 1,
          fields: [] as GraphTimelineField[],
          reason: null,
        },
        ...records.map((r) => ({
          at: r.createdAt.toISOString(),
          kind: "UPDATED" as const,
          actorId: r.actorId,
          versionFrom: r.versionFrom,
          versionTo: r.versionTo,
          fields: parseFields(r.fieldsJson),
          reason: r.reason,
        })),
      ],
    };
  }
}
