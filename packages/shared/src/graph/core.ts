import { z } from "zod";
import {
  entityStatusSchema,
  productEntityTypeSchema,
  verificationStatusSchema,
  type EntityStatus,
  type ProductEntityType,
} from "../product-brain.js";
import {
  relationshipTypeSchema,
  type RelationshipDto,
  type RelationshipType,
} from "../relationships.js";

// Stage 3.12.1: Impact Graph architecture contracts.
// The Impact Graph is a projection of the Product Brain, never a second
// graph store: canonical entities/relationships stay in product-brain and
// relationships; this module owns only projections, query contracts,
// analysis result shapes, and the graph event catalogue (spec 3.12.1.2).

// Mirrors RelationshipsService MAX_DEPTH so graph expansion and trace walks
// share one traversal budget.
export const MAX_GRAPH_DEPTH = 10;
export const DEFAULT_GRAPH_DEPTH = 2;
export const MAX_GRAPH_NODES = 500;

export const graphNodeKindSchema = productEntityTypeSchema;
export type GraphNodeKind = ProductEntityType;

export const graphEdgeProvenanceValues = ["CONFIRMED", "INFERRED"] as const;
export const graphEdgeProvenanceSchema = z.enum(graphEdgeProvenanceValues);
export type GraphEdgeProvenance = (typeof graphEdgeProvenanceValues)[number];

/** Why an edge exists in the projection: recorded relationship vs derived. */
export const GRAPH_EDGE_PROVENANCE: Record<GraphEdgeProvenance, string> = {
  CONFIRMED: "Recorded in the Product Brain relationship store.",
  INFERRED: "Derived during projection (e.g. transitive task linkage); not recorded.",
};

// --- Graph event catalogue (spec 3.12.1.4) ---------------------------------
// Canonical entity/relationship changes keep using the existing domain
// events; these describe the projection layer only.
export const graphEventTypeSchema = z.enum([
  "graph.view.created",
  "graph.view.updated",
  "graph.analysis.started",
  "graph.analysis.completed",
  "graph.analysis.failed",
  "graph.projection.invalidated",
]);
export type GraphEventType = z.infer<typeof graphEventTypeSchema>;
export const GRAPH_EVENT_TYPES = graphEventTypeSchema.options;

// --- Actor context (spec 3.12.1.3) ----------------------------------------
// Every production request carries the authenticated actor and the
// authorization scope (project) it was authorized against.
export const graphActorContextSchema = z.object({
  userId: z.string().min(1),
  projectId: z.string().min(1),
});
export type GraphActorContext = z.infer<typeof graphActorContextSchema>;

// --- Projection DTOs (lean set; enriched by 3.12.2) ------------------------
export const graphNodeDtoSchema = z.object({
  id: z.string(),
  kind: graphNodeKindSchema,
  title: z.string(),
  status: entityStatusSchema,
  /** BFS depth from the projection center; 0 for the center/project view. */
  depth: z.number().int().min(0),
  /** True when any incident relationship is STALE (verification) or the node is DRAFT. */
  stale: z.boolean(),
  /** Number of attached SourceReferences (evidence) in the Product Brain. */
  evidenceCount: z.number().int().min(0),
});
export type GraphNodeDto = z.infer<typeof graphNodeDtoSchema>;

export const graphEdgeDtoSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  targetId: z.string(),
  type: relationshipTypeSchema,
  provenance: graphEdgeProvenanceSchema,
  verificationStatus: verificationStatusSchema,
});
export type GraphEdgeDto = z.infer<typeof graphEdgeDtoSchema>;

export const graphProjectionSchema = z.object({
  centerId: z.string().nullable(),
  nodes: z.array(graphNodeDtoSchema),
  edges: z.array(graphEdgeDtoSchema),
  /** True when expansion stopped at a depth/node cap rather than exhaustion. */
  truncated: z.boolean(),
});
export type GraphProjection = z.infer<typeof graphProjectionSchema>;

/** A GraphProjection is the persisted-shape view DTO consumed by the UI. */
export const graphViewDtoSchema = graphProjectionSchema;
export type GraphViewDto = GraphProjection;

// --- Service request contracts (spec 3.12.1.3) -----------------------------
export const graphDirectionSchema = z.enum(["UPSTREAM", "DOWNSTREAM", "BOTH"]);
export type GraphDirection = z.infer<typeof graphDirectionSchema>;

export const neighborhoodRequestSchema = z.object({
  actor: graphActorContextSchema,
  entityId: z.string().min(1),
  depth: z.number().int().min(0).max(MAX_GRAPH_DEPTH).default(DEFAULT_GRAPH_DEPTH),
  direction: graphDirectionSchema.default("BOTH"),
  types: z.array(relationshipTypeSchema).optional(),
  kinds: z.array(graphNodeKindSchema).optional(),
});
export type NeighborhoodRequest = z.infer<typeof neighborhoodRequestSchema>;

export const pathQuerySchema = z.object({
  actor: graphActorContextSchema,
  fromId: z.string().min(1),
  toId: z.string().min(1),
  types: z.array(relationshipTypeSchema).optional(),
  maxDepth: z.number().int().min(1).max(MAX_GRAPH_DEPTH).default(MAX_GRAPH_DEPTH),
});
export type PathQuery = z.infer<typeof pathQuerySchema>;

export const graphPathHopSchema = z.object({
  entityId: z.string(),
  /** Relationship type used to reach this hop; null for the origin. */
  via: relationshipTypeSchema.nullable(),
});
export type GraphPathHop = z.infer<typeof graphPathHopSchema>;

export const graphPathSchema = z.object({
  hops: z.array(graphPathHopSchema),
});
export type GraphPath = z.infer<typeof graphPathSchema>;

export const graphImpactChangeTypeSchema = z.enum(["REMOVE", "UPDATE", "ARCHIVE"]);
export type GraphImpactChangeType = z.infer<typeof graphImpactChangeTypeSchema>;

export const graphImpactRequestSchema = z.object({
  actor: graphActorContextSchema,
  entityId: z.string().min(1),
  changeType: graphImpactChangeTypeSchema,
});
export type GraphImpactRequest = z.infer<typeof graphImpactRequestSchema>;

/** Lean impact result; the full report DTO lands in 3.12.10. */
export const graphImpactResultSchema = z.object({
  centerId: z.string(),
  changeType: graphImpactChangeTypeSchema,
  affectedNodeIds: z.array(z.string()),
  affectedEdgeIds: z.array(z.string()),
});
export type GraphImpactResult = z.infer<typeof graphImpactResultSchema>;

export const graphComparisonRequestSchema = z.object({
  actor: graphActorContextSchema,
  entityId: z.string().nullable(),
  baselineLabel: z.string().min(1),
  candidateLabel: z.string().min(1),
});
export type GraphComparisonRequest = z.infer<typeof graphComparisonRequestSchema>;

export const graphDiffSchema = z.object({
  addedNodeIds: z.array(z.string()),
  removedNodeIds: z.array(z.string()),
  addedEdgeIds: z.array(z.string()),
  removedEdgeIds: z.array(z.string()),
});
export type GraphDiff = z.infer<typeof graphDiffSchema>;

export const historicalGraphRequestSchema = z.object({
  actor: graphActorContextSchema,
  entityId: z.string().nullable(),
  atVersion: z.number().int().min(0),
});
export type HistoricalGraphRequest = z.infer<typeof historicalGraphRequestSchema>;

// --- HTTP query contracts (3.12.3) ----------------------------------------
// CSV query params validated at the controller boundary via
// ZodValidationPipe; absent params stay undefined.
function csvQuery<T extends z.ZodTypeAny>(item: T) {
  return z
    .string()
    .optional()
    .transform((v) =>
      v
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item).optional());
}

export const graphKindsQuerySchema = csvQuery(graphNodeKindSchema);
export const graphTypesQuerySchema = csvQuery(relationshipTypeSchema);
export const graphLimitQuerySchema = z.coerce.number().int().min(1).max(MAX_GRAPH_NODES);
export const graphOffsetQuerySchema = z.coerce.number().int().min(0);
export const graphDepthQuerySchema = z.coerce.number().int().min(0).max(MAX_GRAPH_DEPTH);

export interface ProjectGraphQuery {
  kinds?: ProductEntityType[];
  types?: RelationshipType[];
  limit?: number;
  offset?: number;
  /** Case-insensitive substring match on node titles. */
  q?: string;
  /** When set, only nodes with matching staleness are returned. */
  stale?: boolean;
  /** When set, only nodes with/without evidence (source references) are returned. */
  hasEvidence?: boolean;
}

export interface GraphExpandQuery {
  depth?: number;
  direction?: GraphDirection;
  types?: RelationshipType[];
  kinds?: ProductEntityType[];
  q?: string;
  stale?: boolean;
  hasEvidence?: boolean;
}

export const graphSearchQuerySchema = z.string().trim().min(1).max(200);
/** Raw "true"/"false" query param; controllers map it to boolean. */
export const graphBoolQuerySchema = z.enum(["true", "false"]).optional();

/**
 * Service contract from spec 3.12.1.3. Implementations must authorize via
 * the actor context (project scope) before any read; compareStates and
 * getHistoricalGraph are realized by 3.12.14/3.12.17 in the next batch.
 */
export interface ImpactGraphService {
  getNeighborhood(request: NeighborhoodRequest): Promise<GraphProjection>;
  findPaths(request: PathQuery): Promise<GraphPath[]>;
  analyzeImpact(request: GraphImpactRequest): Promise<GraphImpactResult>;
  compareStates(request: GraphComparisonRequest): Promise<GraphDiff>;
  getHistoricalGraph(request: HistoricalGraphRequest): Promise<GraphProjection>;
}

export type { EntityStatus, ProductEntityType, RelationshipDto, RelationshipType };
