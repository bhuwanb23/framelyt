import { z } from "zod";
import {
  entityStatusSchema,
  productEntityTypeSchema,
  verificationStatusSchema,
  type EntityStatus,
  type ProductEntityType,
} from "../product-brain.js";
import {
  relationshipDtoSchema,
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

// --- Traceability (3.12.8): evidence-carrying path between two entities ----
export const graphTraceEvidenceRefSchema = z.object({
  id: z.string(),
  sourceLocation: z.string(),
  excerpt: z.string().nullable(),
  verificationStatus: verificationStatusSchema,
});
export type GraphTraceEvidenceRef = z.infer<typeof graphTraceEvidenceRefSchema>;

export const graphTraceHopSchema = z.object({
  entityId: z.string(),
  kind: graphNodeKindSchema,
  title: z.string(),
  /** Relationship type used to reach this hop; null for the origin. */
  via: relationshipTypeSchema.nullable(),
  /** Relationship row id used to reach this hop; null for the origin. */
  edgeId: z.string().nullable(),
  /** OUT follows source->target, IN walks target->source backwards; null origin. */
  direction: z.enum(["OUT", "IN"]).nullable(),
  /** Source references attached to this entity (capped per hop by the API). */
  evidence: z.array(graphTraceEvidenceRefSchema),
  /** True when the hop carries no evidence — a traceability gap marker. */
  missingEvidence: z.boolean(),
});
export type GraphTraceHop = z.infer<typeof graphTraceHopSchema>;

export const graphTraceResultSchema = z.object({
  fromId: z.string(),
  toId: z.string(),
  /** False when no path exists within the depth budget (hops is then empty). */
  found: z.boolean(),
  hops: z.array(graphTraceHopSchema),
});
export type GraphTraceResult = z.infer<typeof graphTraceResultSchema>;

/** HTTP query shape for GET entities/:id/graph/path (3.12.8). */
export interface GraphPathHttpQuery {
  toId: string;
  types?: RelationshipType[];
  maxDepth?: number;
}

export const graphPathTargetQuerySchema = z.string().trim().min(1).max(200);

// --- Dependency analysis (3.12.9) -------------------------------------------
// Structural findings over a projection. CRITICAL_PATH_CANDIDATE is a chain
// length observation only: without duration/scheduling data the graph cannot
// conclude delivery criticality (spec 3.12.9 acceptance gate).
export const graphFindingKindSchema = z.enum([
  "BLOCKER_CHAIN",
  "CRITICAL_PATH_CANDIDATE",
  "DEPENDENCY_CYCLE",
  "HIGHLY_CONNECTED",
  "ORPHAN",
  "STALE_LINK",
  "COVERAGE_GAP",
]);
export type GraphFindingKind = z.infer<typeof graphFindingKindSchema>;

export const graphFindingSeveritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);
export type GraphFindingSeverity = z.infer<typeof graphFindingSeveritySchema>;

export const graphFindingMetricsSchema = z.object({
  chainLength: z.number().int().min(0).optional(),
  degree: z.number().int().min(0).optional(),
  dependents: z.number().int().min(0).optional(),
});
export type GraphFindingMetrics = z.infer<typeof graphFindingMetricsSchema>;

export const graphFindingSchema = z.object({
  kind: graphFindingKindSchema,
  severity: graphFindingSeveritySchema,
  entityIds: z.array(z.string()),
  edgeIds: z.array(z.string()),
  message: z.string(),
  metrics: graphFindingMetricsSchema.optional(),
});
export type GraphFinding = z.infer<typeof graphFindingSchema>;

export const graphAnalysisSchema = z.object({
  findings: z.array(graphFindingSchema),
  nodeCount: z.number().int().min(0),
  edgeCount: z.number().int().min(0),
});
export type GraphAnalysis = z.infer<typeof graphAnalysisSchema>;

/** Degree at/above which a node is reported as a hub/bottleneck candidate. */
export const GRAPH_HUB_MIN_DEGREE = 5;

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

// --- Simulated impact report (3.12.10) --------------------------------------
// Read-only consequence payload mirroring RoadmapImpactPreview shapes
// (affected items with reasons + stale links). Nothing is written.
export const graphSimulateImpactSchema = z
  .object({
    changeType: graphImpactChangeTypeSchema,
    maxDepth: z.coerce.number().int().min(1).max(MAX_GRAPH_DEPTH).optional(),
  })
  .strict();
export type GraphSimulateImpactInput = z.infer<typeof graphSimulateImpactSchema>;

export const graphImpactAffectedNodeSchema = z.object({
  entityId: z.string(),
  kind: graphNodeKindSchema,
  title: z.string(),
  /** Hop distance from the simulated entity (1 = direct neighbor). */
  depth: z.number().int().min(1),
  direct: z.boolean(),
  /** Relationship types along the shortest causal path from the center. */
  viaTypes: z.array(relationshipTypeSchema),
  /** CONFIRMED only for direct neighbors reached over a SUPPORTED edge. */
  certainty: z.enum(["CONFIRMED", "INFERRED"]),
  reason: z.string(),
});
export type GraphImpactAffectedNode = z.infer<typeof graphImpactAffectedNodeSchema>;

export const graphImpactReportSchema = z.object({
  entityId: z.string(),
  changeType: graphImpactChangeTypeSchema,
  affectedNodes: z.array(graphImpactAffectedNodeSchema),
  affectedEdgeIds: z.array(z.string()),
  staleEdgeIds: z.array(z.string()),
  summary: z.object({
    direct: z.number().int().min(0),
    transitive: z.number().int().min(0),
    total: z.number().int().min(0),
  }),
});
export type GraphImpactReport = z.infer<typeof graphImpactReportSchema>;

// --- Graph assistant Q&A (3.12.11) ------------------------------------------
// Deterministic fake-provider answers grounded in a projected subgraph:
// citations are node/edge ids from that subgraph, validated server-side.
export const graphAskSchema = z
  .object({
    question: z.string().trim().min(1).max(1000),
  })
  .strict();
export type GraphAskInput = z.infer<typeof graphAskSchema>;

export const graphAnswerSchema = z.object({
  answer: z.string(),
  nodeIds: z.array(z.string()),
  edgeIds: z.array(z.string()),
});
export type GraphAnswer = z.infer<typeof graphAnswerSchema>;

// --- Relationship suggestions (3.12.12) --------------------------------------
// Deterministic missing-link proposals with evidence + confidence. Nothing
// is written until a suggestion is explicitly accepted (and then only via
// RelationshipsService); dismissing never writes.
export const graphSuggestionKindSchema = z.enum([
  "UNLINKED_TASK_REQUIREMENT",
  "MILESTONE_WITHOUT_TASKS",
  "REQUIREMENT_WITHOUT_EVIDENCE",
  "STALE_LINK",
]);
export type GraphSuggestionKind = z.infer<typeof graphSuggestionKindSchema>;

export const graphSuggestionSchema = z.object({
  /** Stable recomputation key: kind:sourceId>targetId:type (STALE_LINK: kind:edgeId). */
  key: z.string(),
  kind: graphSuggestionKindSchema,
  sourceId: z.string(),
  sourceTitle: z.string(),
  sourceKind: graphNodeKindSchema,
  targetId: z.string(),
  targetTitle: z.string(),
  targetKind: graphNodeKindSchema,
  type: relationshipTypeSchema,
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.string()),
  /** Fake-provider narration merged by the API; null when narration unavailable. */
  narration: z.string().nullable(),
});
export type GraphSuggestion = z.infer<typeof graphSuggestionSchema>;

export const graphSuggestionsSchema = z.object({
  suggestions: z.array(graphSuggestionSchema),
});
export type GraphSuggestions = z.infer<typeof graphSuggestionsSchema>;

export const graphSuggestionDecisionSchema = z
  .object({
    key: z.string().trim().min(1).max(500),
  })
  .strict();
export type GraphSuggestionDecisionInput = z.infer<typeof graphSuggestionDecisionSchema>;

export const graphSuggestionDecisionResultSchema = z.object({
  status: z.enum(["CREATED", "ACKNOWLEDGED", "DISMISSED"]),
  key: z.string(),
  relationship: relationshipDtoSchema.nullable(),
});
export type GraphSuggestionDecisionResult = z.infer<typeof graphSuggestionDecisionResultSchema>;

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
