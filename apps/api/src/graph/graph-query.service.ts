import { Inject, Injectable } from "@nestjs/common";
import type { GraphExpandQuery, GraphProjection, ProjectGraphQuery } from "@onesource/shared";
import { GraphProjectionService } from "./graph-projection.service.js";

/**
 * Stage 3.12.3: Graph Query & Retrieval Engine facade.
 * Owns filter/pagination semantics on top of capped projections; all reads
 * stay authorized through the projection engine (assertProjectAccess /
 * assertEntityAccess). Pagination is node-window based: edges are always
 * restricted to the returned node set so the view stays self-consistent.
 */
@Injectable()
export class GraphQueryService {
  constructor(
    @Inject(GraphProjectionService) private readonly projection: GraphProjectionService,
  ) {}

  async getProjectGraph(
    userId: string,
    projectId: string,
    query: ProjectGraphQuery,
  ): Promise<GraphProjection> {
    const full = await this.projection.projectProjectGraph(userId, projectId);
    let nodes = full.nodes;
    if (query.kinds?.length) {
      const kinds = new Set(query.kinds);
      nodes = nodes.filter((n) => kinds.has(n.kind));
    }
    nodes = this.applyNodeFilters(nodes, query, null);
    let edges = full.edges;
    if (query.types?.length) {
      const types = new Set(query.types);
      edges = edges.filter((e) => types.has(e.type));
    }
    const offset = query.offset ?? 0;
    const paged =
      query.limit !== undefined ? nodes.slice(offset, offset + query.limit) : nodes.slice(offset);
    const included = new Set(paged.map((n) => n.id));
    const truncated = full.truncated || paged.length !== nodes.length || offset > 0;
    return {
      centerId: full.centerId,
      nodes: paged,
      edges: edges.filter((e) => included.has(e.sourceId) && included.has(e.targetId)),
      truncated,
    };
  }

  async expandNeighborhood(
    userId: string,
    entityId: string,
    query: GraphExpandQuery,
  ): Promise<GraphProjection> {
    const full = await this.projection.projectNeighborhood(userId, entityId, query);
    const nodes = this.applyNodeFilters(full.nodes, query, entityId);
    const included = new Set(nodes.map((n) => n.id));
    return {
      centerId: full.centerId,
      nodes,
      edges: full.edges.filter((e) => included.has(e.sourceId) && included.has(e.targetId)),
      truncated: full.truncated || nodes.length !== full.nodes.length,
    };
  }

  /** Title-search / staleness / evidence filters; the expansion center is always kept. */
  private applyNodeFilters(
    nodes: GraphProjection["nodes"],
    query: { q?: string; stale?: boolean; hasEvidence?: boolean },
    keepId: string | null,
  ): GraphProjection["nodes"] {
    let out = nodes;
    if (query.q) {
      const needle = query.q.toLowerCase();
      out = out.filter((n) => n.id === keepId || n.title.toLowerCase().includes(needle));
    }
    if (query.stale !== undefined) {
      out = out.filter((n) => n.id === keepId || n.stale === query.stale);
    }
    if (query.hasEvidence !== undefined) {
      out = out.filter((n) => n.id === keepId || n.evidenceCount > 0 === query.hasEvidence);
    }
    return out;
  }
}
