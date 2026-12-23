import { Inject, Injectable, NotFoundException } from "@nestjs/common";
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

  /** Whole-project projection: every non-archived entity (capped) + recorded edges among them. */
  async projectProjectGraph(userId: string, projectId: string): Promise<GraphProjection> {
    await this.authz.assertProjectAccess(userId, projectId);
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

    for (let depth = 1; depth <= maxDepth && frontier.length > 0; depth += 1) {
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
        if (nodeRows.size >= MAX_GRAPH_NODES) {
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
