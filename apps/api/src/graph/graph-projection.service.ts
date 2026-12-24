import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@onesource/database";
import {
  DEFAULT_GRAPH_DEPTH,
  MAX_GRAPH_DEPTH,
  MAX_GRAPH_NODES,
  type EntityStatus,
  type GraphEdgeDto,
  type GraphNodeDto,
  type GraphProjection,
  type GraphExpandQuery,
  type GraphPathHttpQuery,
  type GraphTraceResult,
  type ProductEntityType,
  type RelationshipType,
  type VerificationStatus,
} from "@onesource/shared";
import { AuthorizationService } from "../common/authorization.service.js";

/**
 * Stage 3.12.2: Graph Projection Engine.
 * Converts canonical Product Brain entities + relationships into visual
 * GraphProjection DTOs. This is a read-only view: no graph tables are
 * written and no traversal logic is duplicated from the relationship
 * engine's guards (depth cap, cycle-safe seen-set, ARCHIVED skip) — it
 * mirrors them while retaining edges, which RelationshipsService.walk
 * discards.
 */

type EntityRow = {
  id: string;
  workspaceId: string;
  type: string;
  title: string;
  status: string;
  _count: { sourceReferences: number };
};

type EdgeRow = {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
  verificationStatus: string;
};

/**
 * Stage 3.12.23 hardening: wall-clock budget for BFS traversals. Exceeding
 * it stops expansion with `truncated=true` (graceful degradation — a partial
 * projection beats a hung request). Env-tunable; default 3s sits above the
 * spec's 2s five-hop p95 target so healthy graphs never trip it.
 */
export const GRAPH_TRAVERSAL_BUDGET_MS =
  Number(process.env.GRAPH_TRAVERSAL_BUDGET_MS) > 0
    ? Number(process.env.GRAPH_TRAVERSAL_BUDGET_MS)
    : 3000;

const entitySelect = {
  id: true,
  workspaceId: true,
  type: true,
  title: true,
  status: true,
  _count: { select: { sourceReferences: true } },
} as const;

@Injectable()
export class GraphProjectionService {
  constructor(@Inject(AuthorizationService) private readonly authz: AuthorizationService) {}

  /**
   * Stage 3.12.23: whole-project projection cache, single-flight per project.
   * Validity = the 3.12.18 freshness version (ChangeRecord count + latest
   * timestamp): any domain mutation advances it, so hits are never stale
   * beyond the version check itself. Authorization always runs BEFORE the
   * cache is consulted, so cached data can never leak to outsiders.
   */
  private readonly projectGraphCache = new Map<
    string,
    { version: string; promise: Promise<GraphProjection> }
  >();

  private async freshnessVersionKey(projectId: string): Promise<string> {
    const where = { projectId, subject: { in: ["ENTITY", "RELATIONSHIP"] } };
    const [count, latest] = await Promise.all([
      prisma.changeRecord.count({ where }),
      prisma.changeRecord.findFirst({
        where,
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);
    return `${count}:${latest?.createdAt.toISOString() ?? "none"}`;
  }

  /** Whole-project projection: every non-archived entity (capped) + recorded edges among them. */
  async projectProjectGraph(userId: string, projectId: string): Promise<GraphProjection> {
    await this.authz.assertProjectAccess(userId, projectId);
    const version = await this.freshnessVersionKey(projectId);
    const hit = this.projectGraphCache.get(projectId);
    if (hit && hit.version === version) return hit.promise;
    const promise = this.computeProjectGraph(projectId).catch((err) => {
      // Never cache failures: evict so the next caller retries (concurrent
      // identical requests still share this single attempt).
      const current = this.projectGraphCache.get(projectId);
      if (current?.promise === promise) this.projectGraphCache.delete(projectId);
      throw err;
    });
    this.projectGraphCache.set(projectId, { version, promise });
    return promise;
  }

  private async computeProjectGraph(projectId: string): Promise<GraphProjection> {
    const entities = await prisma.productEntity.findMany({
      where: { projectId, status: { not: "ARCHIVED" } },
      select: entitySelect,
      orderBy: { updatedAt: "desc" },
      take: MAX_GRAPH_NODES + 1,
    });
    const truncated = entities.length > MAX_GRAPH_NODES;
    const rows = (truncated
      ? entities.slice(0, MAX_GRAPH_NODES)
      : entities) as unknown as EntityRow[];
    const ids = rows.map((r) => r.id);
    const rels =
      ids.length > 0
        ? ((await prisma.relationship.findMany({
            where: { sourceId: { in: ids }, targetId: { in: ids } },
            select: {
              id: true,
              sourceId: true,
              targetId: true,
              type: true,
              verificationStatus: true,
            },
          })) as unknown as EdgeRow[])
        : [];
    const nodeRows = new Map(rows.map((r) => [r.id, r]));
    return this.assemble(null, new Map(ids.map((id) => [id, 0])), nodeRows, rels, truncated, null);
  }

  /** Centered neighborhood projection with depth/direction/type/kind filters. */
  async projectNeighborhood(
    userId: string,
    entityId: string,
    options: GraphExpandQuery,
  ): Promise<GraphProjection> {
    const center = await this.loadEntityWithCount(userId, entityId);
    const kindFilter = options.kinds?.length ? new Set(options.kinds) : null;
    const typeWhere = options.types?.length ? { type: { in: options.types } } : {};
    const maxDepth = Math.min(options.depth ?? DEFAULT_GRAPH_DEPTH, MAX_GRAPH_DEPTH);

    const nodeRows = new Map<string, EntityRow>([[center.id, center]]);
    const depthOf = new Map<string, number>([[center.id, 0]]);
    const edgeRows = new Map<string, EdgeRow>();
    let truncated = false;
    let frontier = [center.id];
    // 3.12.23: wall-clock budget — degrade to a truncated partial view.
    const startedAt = Date.now();
    const overBudget = () => Date.now() - startedAt > GRAPH_TRAVERSAL_BUDGET_MS;

    for (let depth = 1; depth <= maxDepth && frontier.length > 0; depth += 1) {
      if (overBudget()) {
        truncated = true;
        break;
      }
      const discovered = new Map<string, EntityRow>();
      const collectEdge = (rel: EdgeRow, other: EntityRow) => {
        if (!edgeRows.has(rel.id)) edgeRows.set(rel.id, rel);
        if (other.status !== "ARCHIVED") discovered.set(other.id, other);
      };

      if ((options.direction ?? "BOTH") !== "UPSTREAM") {
        const rels = await prisma.relationship.findMany({
          where: { sourceId: { in: frontier }, ...typeWhere },
          select: {
            id: true,
            sourceId: true,
            targetId: true,
            type: true,
            verificationStatus: true,
            target: { select: entitySelect },
          },
        });
        for (const rel of rels)
          collectEdge(rel as unknown as EdgeRow, rel.target as unknown as EntityRow);
      }
      if ((options.direction ?? "BOTH") !== "DOWNSTREAM") {
        const rels = await prisma.relationship.findMany({
          where: { targetId: { in: frontier }, ...typeWhere },
          select: {
            id: true,
            sourceId: true,
            targetId: true,
            type: true,
            verificationStatus: true,
            source: { select: entitySelect },
          },
        });
        for (const rel of rels)
          collectEdge(rel as unknown as EdgeRow, rel.source as unknown as EntityRow);
      }

      frontier = [];
      for (const [id, row] of discovered) {
        if (depthOf.has(id)) continue;
        depthOf.set(id, depth);
        nodeRows.set(id, row);
        frontier.push(id);
        if (nodeRows.size >= MAX_GRAPH_NODES || overBudget()) {
          truncated = true;
          break;
        }
      }
      if (truncated) break;
    }

    return this.assemble(
      center.id,
      depthOf,
      nodeRows,
      [...edgeRows.values()],
      truncated,
      kindFilter,
    );
  }

  /**
   * Stage 3.12.8: shortest recorded path between two entities (BFS over the
   * relationships store, both directions; each hop records the traversal
   * direction). Cycle-safe via a visited set, depth capped at
   * MAX_GRAPH_DEPTH, node budget MAX_GRAPH_NODES. Every hop carries its
   * source-reference evidence (capped at 5) or a missing-evidence marker so
   * traceability gaps are visible without a second query.
   */
  async findTracePath(
    userId: string,
    fromId: string,
    toId: string,
    options: GraphPathHttpQuery,
  ): Promise<GraphTraceResult> {
    const from = await this.loadEntityWithCount(userId, fromId);
    const to = await this.loadEntityWithCount(userId, toId);
    const scopes = await prisma.productEntity.findMany({
      where: { id: { in: [fromId, toId] } },
      select: { id: true, projectId: true },
    });
    const fromProject = scopes.find((s) => s.id === fromId)?.projectId;
    const toProject = scopes.find((s) => s.id === toId)?.projectId;
    if (fromProject !== toProject) {
      throw new BadRequestException("From and to entities belong to different projects");
    }

    type HopSeed = {
      entityId: string;
      via: string | null;
      edgeId: string | null;
      direction: "OUT" | "IN" | null;
    };
    const buildResult = async (
      found: boolean,
      hops: HopSeed[],
      rows: Map<string, EntityRow>,
    ): Promise<GraphTraceResult> => {
      const ids = hops.map((h) => h.entityId);
      const refs =
        ids.length > 0
          ? await prisma.sourceReference.findMany({
              where: { entityId: { in: ids } },
              select: {
                id: true,
                entityId: true,
                sourceLocation: true,
                excerpt: true,
                verificationStatus: true,
              },
              orderBy: { createdAt: "asc" },
            })
          : [];
      const byEntity = new Map<string, GraphTraceResult["hops"][number]["evidence"]>();
      for (const r of refs) {
        const list = byEntity.get(r.entityId) ?? [];
        if (list.length < 5) {
          list.push({
            id: r.id,
            sourceLocation: r.sourceLocation,
            excerpt: r.excerpt,
            verificationStatus: r.verificationStatus as VerificationStatus,
          });
        }
        byEntity.set(r.entityId, list);
      }
      return {
        fromId,
        toId,
        found,
        hops: hops.map((h) => {
          const row = rows.get(h.entityId);
          const evidence = byEntity.get(h.entityId) ?? [];
          return {
            entityId: h.entityId,
            kind: (row?.type ?? "") as ProductEntityType,
            title: row?.title ?? "",
            via: h.via as RelationshipType | null,
            edgeId: h.edgeId,
            direction: h.direction,
            evidence,
            missingEvidence: evidence.length === 0,
          };
        }),
      };
    };

    const originRows = new Map<string, EntityRow>([
      [from.id, from],
      [to.id, to],
    ]);
    if (fromId === toId) {
      return buildResult(
        true,
        [{ entityId: fromId, via: null, edgeId: null, direction: null }],
        originRows,
      );
    }

    const maxDepth = Math.min(options.maxDepth ?? MAX_GRAPH_DEPTH, MAX_GRAPH_DEPTH);
    const typeWhere = options.types?.length ? { type: { in: options.types } } : {};
    const nodeRows = new Map<string, EntityRow>([[from.id, from]]);
    const parent = new Map<string, { parentId: string; edge: EdgeRow; direction: "OUT" | "IN" }>();
    const visited = new Set<string>([fromId]);
    let frontier = [fromId];
    let foundAt: string | null = null;
    // 3.12.23: same wall-clock budget as neighborhood expansion; on expiry
    // the walk stops and reports "no path within budget" (found=false).
    const startedAt = Date.now();

    for (let depth = 1; depth <= maxDepth && frontier.length > 0 && !foundAt; depth += 1) {
      if (Date.now() - startedAt > GRAPH_TRAVERSAL_BUDGET_MS) break;
      const next: string[] = [];
      const consider = (rel: EdgeRow, other: EntityRow, direction: "OUT" | "IN") => {
        if (visited.has(other.id) || other.status === "ARCHIVED") return;
        visited.add(other.id);
        parent.set(other.id, {
          parentId: rel.sourceId === other.id ? rel.targetId : rel.sourceId,
          edge: rel,
          direction,
        });
        nodeRows.set(other.id, other);
        next.push(other.id);
        if (other.id === toId) foundAt = other.id;
      };
      const outRels = await prisma.relationship.findMany({
        where: { sourceId: { in: frontier }, ...typeWhere },
        select: {
          id: true,
          sourceId: true,
          targetId: true,
          type: true,
          verificationStatus: true,
          target: { select: entitySelect },
        },
      });
      for (const rel of outRels)
        consider(rel as unknown as EdgeRow, rel.target as unknown as EntityRow, "OUT");
      if (!foundAt) {
        const inRels = await prisma.relationship.findMany({
          where: { targetId: { in: frontier }, ...typeWhere },
          select: {
            id: true,
            sourceId: true,
            targetId: true,
            type: true,
            verificationStatus: true,
            source: { select: entitySelect },
          },
        });
        for (const rel of inRels)
          consider(rel as unknown as EdgeRow, rel.source as unknown as EntityRow, "IN");
      }
      frontier = next;
      if (visited.size > MAX_GRAPH_NODES) break;
    }

    if (!foundAt) return buildResult(false, [], originRows);

    const chain: HopSeed[] = [];
    let cursor: string | null = toId;
    while (cursor !== null) {
      if (cursor === fromId) {
        chain.push({ entityId: cursor, via: null, edgeId: null, direction: null });
        cursor = null;
      } else {
        const step = parent.get(cursor);
        if (!step) break;
        chain.push({
          entityId: cursor,
          via: step.edge.type,
          edgeId: step.edge.id,
          direction: step.direction,
        });
        cursor = step.parentId;
      }
    }
    chain.reverse();
    nodeRows.set(to.id, to);
    return buildResult(true, chain, nodeRows);
  }

  assemble(
    centerId: string | null,
    depthOf: Map<string, number>,
    nodeRows: Map<string, EntityRow>,
    edgeRows: EdgeRow[],
    truncated: boolean,
    kindFilter: Set<string> | null,
  ): GraphProjection {
    const included = new Set<string>();
    for (const row of nodeRows.values()) {
      if (row.id === centerId || !kindFilter || kindFilter.has(row.type)) included.add(row.id);
    }
    const staleIds = new Set<string>();
    for (const e of edgeRows) {
      if (e.verificationStatus !== "STALE") continue;
      if (included.has(e.sourceId)) staleIds.add(e.sourceId);
      if (included.has(e.targetId)) staleIds.add(e.targetId);
    }
    const nodes: GraphNodeDto[] = [...included].map((id) => {
      const row = nodeRows.get(id) as EntityRow;
      return {
        id: row.id,
        kind: row.type as ProductEntityType,
        title: row.title,
        status: row.status as EntityStatus,
        depth: depthOf.get(id) ?? 0,
        stale: staleIds.has(id) || row.status === "DRAFT",
        evidenceCount: row._count.sourceReferences,
      };
    });
    const edges: GraphEdgeDto[] = edgeRows
      .filter((e) => included.has(e.sourceId) && included.has(e.targetId))
      .map((e) => ({
        id: e.id,
        sourceId: e.sourceId,
        targetId: e.targetId,
        type: e.type as RelationshipType,
        provenance: "CONFIRMED" as const,
        verificationStatus: e.verificationStatus as VerificationStatus,
      }));
    return { centerId, nodes, edges, truncated };
  }

  private async loadEntityWithCount(userId: string, entityId: string): Promise<EntityRow> {
    const entity = await prisma.productEntity.findUnique({
      where: { id: entityId },
      select: entitySelect,
    });
    if (!entity) throw new NotFoundException("Entity not found");
    await this.authz.assertEntityAccess(userId, entity as unknown as { workspaceId: string });
    return entity as unknown as EntityRow;
  }
}
