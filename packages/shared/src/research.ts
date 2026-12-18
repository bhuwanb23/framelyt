import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { toolNameSchema } from "./agent.js";

// Stage 3.5.1: AI Research Studio contracts (architecture gate).
// 3.5.2/3.5.3: research workspace + persistent sessions, plans, runs,
// sources, findings, and evidence links.
// Research owns sessions, plans, sources, and findings only. Model calls,
// tool execution, evidence indexing, product entities, reports, approvals,
// and background jobs stay with existing platform services.
// Boundaries: docs/03-architecture/research-studio-architecture.md

/** The eight research capabilities named in the Stage 3.5 blueprint. */
export const researchCapabilitySchema = z.enum([
  "MARKET",
  "COMPETITOR",
  "CUSTOMER",
  "PRODUCT_DISCOVERY",
  "TECHNICAL",
  "BUSINESS",
  "INDUSTRY",
  "VALIDATION",
]);
export type ResearchCapability = z.infer<typeof researchCapabilitySchema>;

export const researchDepthSchema = z.enum(["quick", "standard", "deep"]);
export type ResearchDepth = z.infer<typeof researchDepthSchema>;

/**
 * Session lifecycle (3.5.3). A plan needs human approval before a run is
 * queued. Terminal states: COMPLETED, FAILED, CANCELLED.
 */
export const researchSessionStatusSchema = z.enum([
  "DRAFT",
  "PLANNED",
  "APPROVED",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export type ResearchSessionStatus = z.infer<typeof researchSessionStatusSchema>;

/**
 * Explicit execution limits. Runs are always finite and never perform
 * external actions (purchases, outreach, messages) in this stage.
 */
export const researchLimitsSchema = z
  .object({
    maxSources: z.number().int().min(1).max(200).default(30),
    maxToolCalls: z.number().int().min(1).max(500).default(60),
    maxFindings: z.number().int().min(1).max(200).default(50),
    maxDurationMs: z.number().int().min(1000).max(3_600_000).default(600_000),
    tokenBudget: z.number().int().min(500).max(16_000).default(4_000),
    allowExternalActions: z.literal(false).default(false),
  })
  .strict();
export type ResearchLimits = z.infer<typeof researchLimitsSchema>;

export const createResearchInputSchema = z
  .object({
    projectId: idSchema,
    title: z.string().trim().min(1).max(160).optional(),
    /** The research objective, written as a question or goal. */
    question: z.string().trim().min(1).max(4000),
    capability: researchCapabilitySchema,
    depth: researchDepthSchema.default("standard"),
    /** Stated research boundaries the user gives (what is in or out of scope). */
    scope: z.string().trim().max(2000).optional(),
    geographicScope: z.string().trim().max(200).optional(),
    industryScope: z.string().trim().max(200).optional(),
    timeScope: z.string().trim().max(200).optional(),
    limits: researchLimitsSchema.partial().optional(),
  })
  .strict();
export type CreateResearchInput = z.infer<typeof createResearchInputSchema>;

/** Request body for POST /projects/:id/research (project id comes from the path). */
export const createResearchRequestSchema = createResearchInputSchema.omit({ projectId: true });
export type CreateResearchRequestInput = z.input<typeof createResearchRequestSchema>;

export const updateResearchRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    question: z.string().trim().min(1).max(4000).optional(),
    capability: researchCapabilitySchema.optional(),
    depth: researchDepthSchema.optional(),
    scope: z.string().trim().max(2000).nullable().optional(),
    geographicScope: z.string().trim().max(200).nullable().optional(),
    industryScope: z.string().trim().max(200).nullable().optional(),
    timeScope: z.string().trim().max(200).nullable().optional(),
    status: researchSessionStatusSchema.optional(),
  })
  .strict();
export type UpdateResearchRequestInput = z.infer<typeof updateResearchRequestSchema>;

/** 3.5.4: plan budget estimate. Clamped to the session limits by the service. */
export const researchPlanBudgetSchema = z
  .object({
    estimatedSources: z.number().int().min(1).max(200),
    estimatedToolCalls: z.number().int().min(1).max(500),
    tokenBudget: z.number().int().min(500).max(16_000),
    timeLimitMs: z.number().int().min(1000).max(3_600_000),
  })
  .strict();
export type ResearchPlanBudget = z.infer<typeof researchPlanBudgetSchema>;

export const researchPlanStepSchema = z
  .object({
    id: idSchema,
    objective: z.string().trim().min(1).max(500),
    capability: researchCapabilitySchema,
    /** Existing tool registry names only (Stage 2.6/3.2.8/3.2.10/3.4.8). */
    requiredTools: z.array(toolNameSchema).max(20),
    expectedOutput: z.string().trim().min(1).max(500),
    completionCondition: z.string().trim().min(1).max(500),
    // 3.5.4 planning engine fields. Older stored plans without these keys
    // still parse: every new field defaults to an empty list.
    questions: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
    sourceTypes: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    dependencies: z.array(idSchema).max(20).default([]),
    expectedOutputs: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
    completionCriteria: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
  })
  .strict();
export type ResearchPlanStep = z.infer<typeof researchPlanStepSchema>;

export const researchPlanSchema = z
  .object({
    summary: z.string().trim().min(1).max(2000),
    inScope: z.array(z.string().trim().min(1).max(300)).max(20),
    outOfScope: z.array(z.string().trim().min(1).max(300)).max(20),
    /** Facts the plan could not find in project context. Shown, never invented. */
    missingInformation: z.array(z.string().trim().min(1).max(300)).max(20),
    steps: z.array(researchPlanStepSchema).min(1).max(20),
    // 3.5.4 planning engine fields (default for older stored plans).
    searchQueries: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
    coverageCriteria: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
    budget: researchPlanBudgetSchema.nullable().default(null),
  })
  .strict();
export type ResearchPlan = z.infer<typeof researchPlanSchema>;

/** 3.5.4: editable plan. Saving edits stores a new plan version (PLANNED). */
export const researchPlanEditRequestSchema = z
  .object({
    summary: z.string().trim().min(1).max(2000).optional(),
    steps: z.array(researchPlanStepSchema).min(1).max(20),
    searchQueries: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
    coverageCriteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    budget: researchPlanBudgetSchema.optional(),
  })
  .strict();
export type ResearchPlanEditRequestInput = z.infer<typeof researchPlanEditRequestSchema>;

/** Persisted plan row: the plan content plus identity and version. */
export const researchPlanDtoSchema = researchPlanSchema.extend({
  id: idSchema,
  sessionId: idSchema,
  version: z.number().int().min(1),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ResearchPlanDto = z.infer<typeof researchPlanDtoSchema>;

/** Where a captured source came from. External sources stay untrusted input. */
export const researchSourceKindSchema = z.enum([
  "EXTERNAL_URL",
  "KNOWLEDGE",
  "PRODUCT_BRAIN",
  "UPLOAD",
]);
export type ResearchSourceKind = z.infer<typeof researchSourceKindSchema>;

export const researchTrustSchema = z.enum(["PRIMARY", "SECONDARY", "UNVERIFIED"]);
export type ResearchTrust = z.infer<typeof researchTrustSchema>;

/** 3.5.6: how the source content was obtained. FAILED/BLOCKED store no content. */
export const researchSourceExtractionStatusSchema = z.enum([
  "MANUAL",
  "EXTRACTED",
  "TRUNCATED",
  "FAILED",
  "BLOCKED",
]);
export type ResearchSourceExtractionStatus = z.infer<typeof researchSourceExtractionStatusSchema>;

export const researchSourceSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  kind: researchSourceKindSchema,
  url: z.string().url().nullable(),
  title: z.string().min(1).max(300),
  publisher: z.string().max(200).nullable(),
  author: z.string().max(200).nullable(),
  publishedAt: timestampSchema.nullable(),
  retrievedAt: timestampSchema,
  /** SHA-256 of the captured text; proves what was stored was reviewed. */
  contentHash: z.string().min(16).max(128),
  trust: researchTrustSchema,
  /** Short captured excerpt shown in the UI. */
  excerpt: z.string().max(4000).nullable(),
  /** Knowledge chunk/source row id when the source is indexed evidence. */
  knowledgeSourceId: z.string().nullable(),
  // 3.5.6 source acquisition metadata (defaults keep older rows parsing).
  originalUrl: z.string().url().nullable().default(null),
  canonicalUrl: z.string().url().nullable().default(null),
  contentType: z.string().max(160).nullable().default(null),
  extractionStatus: researchSourceExtractionStatusSchema.default("MANUAL"),
  sourceVersion: z.number().int().min(1).default(1),
  /** Sanitized snapshot text, when retention policy permits storing it. */
  snapshot: z.string().max(20000).nullable().default(null),
  knowledgeChunkCount: z.number().int().min(0).default(0),
  injectionFlags: z.array(z.string().max(120)).max(20).default([]),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ResearchSource = z.infer<typeof researchSourceSchema>;

export const createResearchSourceInputSchema = z
  .object({
    kind: researchSourceKindSchema.default("UPLOAD"),
    url: z.string().trim().url().max(2000).optional(),
    title: z.string().trim().min(1).max(300),
    publisher: z.string().trim().max(200).optional(),
    author: z.string().trim().max(200).optional(),
    excerpt: z.string().trim().max(4000).optional(),
    trust: researchTrustSchema.default("UNVERIFIED"),
    knowledgeSourceId: z.string().trim().max(200).optional(),
  })
  .strict();
export type CreateResearchSourceInput = z.infer<typeof createResearchSourceInputSchema>;

/**
 * A finding is never plain "fact". It carries its evidence state so the UI
 * can separate researched claims from assumptions and contradictions.
 */
export const researchFindingStatusSchema = z.enum([
  "SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "ASSUMPTION",
]);
export type ResearchFindingStatus = z.infer<typeof researchFindingStatusSchema>;

export const researchFindingSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  capability: researchCapabilitySchema,
  statement: z.string().trim().min(1).max(2000),
  status: researchFindingStatusSchema,
  /** Captured source ids that back (or contradict) this finding. */
  sourceIds: z.array(idSchema).max(50),
  /** 3.5.7: claim ids linked as the specific supporting evidence. */
  claimIds: z.array(idSchema).max(100).default([]),
  notes: z.string().max(2000).nullable(),
  /** Set after the finding is saved to Product Brain as a DRAFT entity. */
  brainEntityId: z.string().nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchFinding = z.infer<typeof researchFindingSchema>;

export const createResearchFindingInputSchema = z
  .object({
    statement: z.string().trim().min(1).max(2000),
    status: researchFindingStatusSchema.default("UNVERIFIED"),
    notes: z.string().trim().max(2000).optional(),
    sourceIds: z.array(idSchema).max(20).default([]),
    /** 3.5.7: link specific claims; their source and quote become evidence rows. */
    claimIds: z.array(idSchema).max(20).default([]),
  })
  .strict();
export type CreateResearchFindingInput = z.infer<typeof createResearchFindingInputSchema>;

export const researchSessionDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema,
  title: z.string().min(1),
  question: z.string().min(1),
  capability: researchCapabilitySchema,
  depth: researchDepthSchema,
  scope: z.string().nullable(),
  geographicScope: z.string().nullable(),
  industryScope: z.string().nullable(),
  timeScope: z.string().nullable(),
  status: researchSessionStatusSchema,
  limits: researchLimitsSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchSessionDto = z.infer<typeof researchSessionDtoSchema>;

/** GET /research/:id: session plus its latest plan and row counts. */
export const researchSessionDetailSchema = researchSessionDtoSchema.extend({
  latestPlan: researchPlanDtoSchema.nullable(),
  counts: z.object({
    sources: z.number().int().min(0),
    findings: z.number().int().min(0),
    runs: z.number().int().min(0),
  }),
});
export type ResearchSessionDetail = z.infer<typeof researchSessionDetailSchema>;

export const researchRunStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "PAUSED",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export type ResearchRunStatus = z.infer<typeof researchRunStatusSchema>;

export const researchRunDtoSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  status: researchRunStatusSchema,
  limits: researchLimitsSchema,
  // 3.5.8 runtime: why the run stopped (null while queued/running/paused).
  stopReason: z
    .enum([
      "COVERAGE_SATISFIED",
      "BUDGET_EXHAUSTED",
      "TIME_EXHAUSTED",
      "USER_CANCELLED",
      "TOOLS_UNAVAILABLE",
      "STEP_LIMIT",
      "SOURCE_LIMIT",
      "FAILED",
    ])
    .nullable(),
  stepCount: z.number().int().min(0),
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type ResearchRunDto = z.infer<typeof researchRunDtoSchema>;
export type ResearchStopReason = NonNullable<ResearchRunDto["stopReason"]>;

/** Research event names (3.5.1.4). Payloads carry ids, never secrets. */
export const researchEventTypeSchema = z.enum([
  "research.session.created",
  "research.plan.ready",
  "research.plan.approved",
  "research.run.started",
  "research.source.captured",
  "research.finding.created",
  "research.run.completed",
  "research.run.failed",
  "research.run.cancelled",
  "research.report.generated",
]);
export type ResearchEventType = z.infer<typeof researchEventTypeSchema>;

export const RESEARCH_EVENT_TYPES = researchEventTypeSchema.options;

/* ------------------------------------------------------------------ */
/* Stage 3.5.6: source acquisition pipeline contracts                  */
/* ------------------------------------------------------------------ */

export const acquireResearchSourceRequestSchema = z
  .object({
    url: z.string().trim().url().max(2000),
    trust: researchTrustSchema.default("UNVERIFIED"),
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type AcquireResearchSourceRequestInput = z.input<typeof acquireResearchSourceRequestSchema>;

export const discoverResearchSourcesRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();
export type DiscoverResearchSourcesRequestInput = z.input<
  typeof discoverResearchSourcesRequestSchema
>;

export const discoveredResearchSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string(),
  retrievedAt: timestampSchema,
  canonicalUrl: z.string().url(),
  alreadyCaptured: z.boolean(),
});
export type DiscoveredResearchSource = z.infer<typeof discoveredResearchSourceSchema>;

/* ------------------------------------------------------------------ */
/* Stage 3.5.7: evidence repository contracts                          */
/* ------------------------------------------------------------------ */

export const researchClaimStatusSchema = z.enum([
  "SUPPORTED",
  "PARTIALLY_SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "OUTDATED",
]);
export type ResearchClaimStatus = z.infer<typeof researchClaimStatusSchema>;

export const researchClaimOriginSchema = z.enum(["USER", "AI_EXTRACTED"]);
export type ResearchClaimOrigin = z.infer<typeof researchClaimOriginSchema>;

export const researchClaimSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  sourceId: idSchema,
  text: z.string().min(1).max(1000),
  quote: z.string().max(2000).nullable(),
  status: researchClaimStatusSchema,
  origin: researchClaimOriginSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchClaim = z.infer<typeof researchClaimSchema>;

export const createResearchClaimInputSchema = z
  .object({
    sourceId: idSchema,
    text: z.string().trim().min(1).max(1000),
    quote: z.string().trim().min(1).max(2000).optional(),
    status: researchClaimStatusSchema.default("UNVERIFIED"),
  })
  .strict();
export type CreateResearchClaimInput = z.infer<typeof createResearchClaimInputSchema>;

export const updateResearchClaimInputSchema = z
  .object({
    text: z.string().trim().min(1).max(1000).optional(),
    quote: z.string().trim().min(1).max(2000).nullable().optional(),
    status: researchClaimStatusSchema.optional(),
  })
  .strict();
export type UpdateResearchClaimInput = z.infer<typeof updateResearchClaimInputSchema>;

export const reviewResearchClaimInputSchema = z
  .object({
    status: researchClaimStatusSchema.optional(),
    note: z.string().trim().min(1).max(1000),
  })
  .strict();
export type ReviewResearchClaimInput = z.infer<typeof reviewResearchClaimInputSchema>;

export const researchClaimHistoryActionSchema = z.enum([
  "CREATED",
  "UPDATED",
  "STATUS_CHANGED",
  "REVIEWED",
  "LINKED",
]);
export type ResearchClaimHistoryAction = z.infer<typeof researchClaimHistoryActionSchema>;

export const researchClaimHistoryEntrySchema = z.object({
  id: idSchema,
  claimId: idSchema,
  action: researchClaimHistoryActionSchema,
  fromStatus: researchClaimStatusSchema.nullable(),
  toStatus: researchClaimStatusSchema.nullable(),
  note: z.string().nullable(),
  actorId: idSchema,
  createdAt: timestampSchema,
});
export type ResearchClaimHistoryEntry = z.infer<typeof researchClaimHistoryEntrySchema>;

/** AI claim extraction response contract (validated; quotes must be grounded). */
export const researchClaimExtractionSchema = z
  .object({
    claims: z
      .array(
        z
          .object({
            text: z.string().trim().min(1).max(1000),
            quote: z.string().trim().min(1).max(2000),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();

export const extractResearchClaimsResultSchema = z.object({
  claims: z.array(researchClaimSchema),
  /** Claims skipped because an identical claim already exists in the session. */
  skipped: z.number().int().min(0),
});
export type ExtractResearchClaimsResult = z.infer<typeof extractResearchClaimsResultSchema>;

export const researchFindingEvidenceSchema = z.object({
  sourceId: idSchema,
  claimId: idSchema.nullable(),
  excerpt: z.string().nullable(),
});
export type ResearchFindingEvidence = z.infer<typeof researchFindingEvidenceSchema>;

export const researchFindingDetailSchema = researchFindingSchema.extend({
  evidence: z.array(researchFindingEvidenceSchema),
});
export type ResearchFindingDetail = z.infer<typeof researchFindingDetailSchema>;

export const researchConflictSchema = z.object({
  claimId: idSchema.nullable(),
  findingId: idSchema.nullable(),
  sourceIds: z.array(idSchema),
  summary: z.string(),
});
export type ResearchConflict = z.infer<typeof researchConflictSchema>;

export const researchDuplicateClaimsSchema = z.object({
  normalizedText: z.string(),
  claimIds: z.array(idSchema),
  sourceIds: z.array(idSchema),
});

export const researchEvidenceRepositorySchema = z.object({
  sessionId: idSchema,
  sources: z.array(researchSourceSchema),
  claims: z.array(researchClaimSchema),
  findings: z.array(researchFindingDetailSchema),
  duplicates: z.array(researchDuplicateClaimsSchema),
  conflicts: z.array(researchConflictSchema),
});
export type ResearchEvidenceRepository = z.infer<typeof researchEvidenceRepositorySchema>;

export const researchSourceComparisonSchema = z.object({
  sources: z.array(
    z.object({
      source: researchSourceSchema,
      claims: z.array(researchClaimSchema),
    }),
  ),
});
export type ResearchSourceComparison = z.infer<typeof researchSourceComparisonSchema>;

/**
 * Actor context required on every ResearchService call. The service checks
 * project access first (outsider 404, viewer 403 on writes), like all others.
 */
export interface ResearchActorContext {
  userId: string;
  projectId: string;
}

export interface ResearchExecutionOptions {
  /** May lower the session limits, never raise them past the contract caps. */
  limits?: Partial<ResearchLimits>;
}

/**
 * 3.5.1.2 service contract. Implementation delegates to existing services;
 * no parallel agent runtime is built.
 * - create -> ResearchSession row (3.5.3)
 * - plan -> baseline plan now; AI planning engine arrives in 3.5.4
 * - execute -> Agent Runtime run from an APPROVED plan (3.5.8)
 * - getSources / getFindings -> stored rows (3.5.3/3.5.7)
 * - generateReport -> Document Studio via DocumentsService (3.5.16/3.5.18)
 * - cancel -> AgentService.cancelRun with run limits respected
 */
/** 3.5.5: connector descriptors and health. Env var NAMES only, never values. */
export const researchConnectorKindSchema = z.enum([
  "WEB_SEARCH",
  "WEB_FETCH",
  "NEWS_SEARCH",
  "OFFICIAL_WEBSITE",
  "DOCUMENTATION",
  "RESEARCH_REPOSITORY",
  "USER_UPLOAD",
]);
export type ResearchConnectorKind = z.infer<typeof researchConnectorKindSchema>;

export const researchConnectorInfoSchema = z.object({
  id: idSchema,
  label: z.string(),
  kind: researchConnectorKindSchema,
  description: z.string(),
  capabilities: z.object({ search: z.boolean(), fetch: z.boolean() }),
  configured: z.boolean(),
  status: z.enum(["ready", "not_configured"]),
  requires: z.array(z.string()),
  rateLimitPerMin: z.number().int().min(1).nullable(),
});
export type ResearchConnectorInfo = z.infer<typeof researchConnectorInfoSchema>;

export const researchConnectorHealthSchema = z.object({
  checkedAt: timestampSchema,
  connectors: z.array(researchConnectorInfoSchema),
});
export type ResearchConnectorHealth = z.infer<typeof researchConnectorHealthSchema>;

export const researchConnectorSearchRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();
export type ResearchConnectorSearchRequestInput = z.infer<
  typeof researchConnectorSearchRequestSchema
>;

export const researchConnectorFetchRequestSchema = z
  .object({ url: z.string().trim().url().max(2000) })
  .strict();
export type ResearchConnectorFetchRequestInput = z.infer<
  typeof researchConnectorFetchRequestSchema
>;

/* ------------------------------------------------------------------ */
/* Stage 3.5.8: research agent runtime contracts                       */
/* ------------------------------------------------------------------ */

/**
 * Spec safety caps for one run (§11). Effective limits are the session
 * limits clamped to these caps by the runtime service.
 */
export const researchRuntimeLimitsSchema = z
  .object({
    maxSteps: z.number().int().min(1).max(200).default(30),
    maxSources: z.number().int().min(1).max(50).default(50),
    maxDurationMs: z.number().int().min(1000).max(900_000).default(900_000),
    maxConcurrentFetches: z.number().int().min(1).max(5).default(5),
    maxRefinementRounds: z.number().int().min(0).max(10).default(3),
  })
  .strict();
export type ResearchRuntimeLimits = z.infer<typeof researchRuntimeLimitsSchema>;

export const researchRunStepKindSchema = z.enum([
  "SEARCH",
  "FETCH",
  "EXTRACT",
  "COVERAGE",
  "REFINE",
  "VERIFY",
  "SYNTHESIZE",
]);
export type ResearchRunStepKind = z.infer<typeof researchRunStepKindSchema>;

export const researchRunStepStatusSchema = z.enum(["RUNNING", "COMPLETED", "FAILED", "SKIPPED"]);
export type ResearchRunStepStatus = z.infer<typeof researchRunStepStatusSchema>;

/** One durable runtime checkpoint. `detail` is kind-specific and ids-only. */
export const researchRunStepSchema = z.object({
  id: idSchema,
  runId: idSchema,
  seq: z.number().int().min(1),
  kind: researchRunStepKindSchema,
  status: researchRunStepStatusSchema,
  detail: z.record(z.string(), z.unknown()).default({}),
  createdAt: timestampSchema,
});
export type ResearchRunStep = z.infer<typeof researchRunStepSchema>;

/** 3.5.8 REFINE step model output: follow-up search queries only. */
export const researchRefinementSchema = z
  .object({
    queries: z.array(z.string().trim().min(1).max(300)).min(1).max(5),
  })
  .strict();
export type ResearchRefinement = z.infer<typeof researchRefinementSchema>;

/**
 * 3.5.8 SYNTHESIZE step model output. Findings may only cite claim ids
 * that exist in the session; ungrounded citations are dropped.
 */
export const researchSynthesisSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200).optional(),
            statement: z.string().trim().min(1).max(2000),
            claimIds: z.array(idSchema).min(1).max(10),
            confidence: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export type ResearchSynthesis = z.infer<typeof researchSynthesisSchema>;

/** Deterministic coverage evaluation result (3.5.8 COVERAGE step). */
export const researchCoverageCriterionResultSchema = z.object({
  criterion: z.string().min(1),
  met: z.boolean(),
  required: z.number().int().min(0),
  evidenceCount: z.number().int().min(0),
});
export type ResearchCoverageCriterionResult = z.infer<typeof researchCoverageCriterionResultSchema>;

export const researchCoverageSummarySchema = z.object({
  criteria: z.array(researchCoverageCriterionResultSchema),
  queriesTotal: z.number().int().min(0),
  queriesDone: z.number().int().min(0),
  sourcesAcquired: z.number().int().min(0),
  claimsExtracted: z.number().int().min(0),
  satisfied: z.boolean(),
});
export type ResearchCoverageSummary = z.infer<typeof researchCoverageSummarySchema>;

// ---------------------------------------------------------------------------
// 3.5.9: Market Research Engine. Every sizing figure is typed by provenance:
// PUBLISHED (cites a session claim/source), CALCULATED (amount must equal
// the product of its traced inputs; the server recomputes), ASSUMPTION
// (explicitly unverified), or UNSUPPORTED (no provenance — never a number).
// The server downgrades figures whose provenance does not check out.
// ---------------------------------------------------------------------------

export const marketSizingFigureTypeSchema = z.enum([
  "PUBLISHED",
  "CALCULATED",
  "ASSUMPTION",
  "UNSUPPORTED",
]);
export type MarketSizingFigureType = z.infer<typeof marketSizingFigureTypeSchema>;

export const marketSizingTierSchema = z.enum(["TAM", "SAM", "SOM"]);
export type MarketSizingTier = z.infer<typeof marketSizingTierSchema>;

export const marketSizingInputSchema = z
  .object({
    label: z.string().trim().min(1).max(200),
    value: z.number().finite(),
    kind: z.enum(["CLAIM", "SOURCE", "ASSUMPTION"]),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
  })
  .strict();
export type MarketSizingInput = z.infer<typeof marketSizingInputSchema>;

export const marketSizingFigureSchema = z
  .object({
    tier: marketSizingTierSchema,
    label: z.string().trim().min(1).max(200),
    type: marketSizingFigureTypeSchema,
    amount: z.number().finite().nullable().default(null),
    currency: z.string().trim().min(1).max(8).nullable().default(null),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
    formula: z.string().trim().min(1).max(500).nullable().default(null),
    inputs: z.array(marketSizingInputSchema).max(10).default([]),
    note: z.string().trim().max(500).nullable().default(null),
  })
  .strict();
export type MarketSizingFigure = z.infer<typeof marketSizingFigureSchema>;

export const marketReportSectionItemSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type MarketReportSectionItem = z.infer<typeof marketReportSectionItemSchema>;

export const marketSegmentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type MarketSegment = z.infer<typeof marketSegmentSchema>;

export const marketReportSchema = z
  .object({
    landscape: z.string().trim().min(1).max(4000),
    segments: z.array(marketSegmentSchema).max(20).default([]),
    geography: z.array(marketSegmentSchema).max(20).default([]),
    trends: z.array(marketReportSectionItemSchema).max(20).default([]),
    growthDrivers: z.array(marketReportSectionItemSchema).max(20).default([]),
    barriers: z.array(marketReportSectionItemSchema).max(20).default([]),
    regulatory: z.array(marketReportSectionItemSchema).max(20).default([]),
    opportunity: z.string().trim().min(1).max(4000),
    sizing: z
      .object({
        tam: marketSizingFigureSchema.nullable().default(null),
        sam: marketSizingFigureSchema.nullable().default(null),
        som: marketSizingFigureSchema.nullable().default(null),
      })
      .strict(),
  })
  .strict();
export type MarketReport = z.infer<typeof marketReportSchema>;

export const generateMarketAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateMarketAnalysisRequestInput = z.infer<
  typeof generateMarketAnalysisRequestSchema
>;

/** Persisted market analysis snapshot (3.5.9 `research_analyses` row). */
export const marketAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("MARKET"),
    runId: idSchema.nullable(),
    report: marketReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type MarketAnalysisDto = z.infer<typeof marketAnalysisDtoSchema>;

// ---------------------------------------------------------------------------
// 3.5.10: Competitor Intelligence Engine. The critical distinction is
// structural: a capability with no evidence is UNVERIFIED or NOT_MENTIONED,
// never asserted absent. VERIFIED requires evidence whose quote matches the
// cited claim (3.5.7 grounding pattern, enforced server-side).
// ---------------------------------------------------------------------------

export const competitorCapabilityStatusSchema = z.enum(["VERIFIED", "UNVERIFIED", "NOT_MENTIONED"]);
export type CompetitorCapabilityStatus = z.infer<typeof competitorCapabilityStatusSchema>;

export const competitorEvidenceSchema = z
  .object({
    claimId: idSchema,
    quote: z.string().trim().min(1).max(1000),
    sourceId: idSchema,
    retrievedAt: timestampSchema,
  })
  .strict();
export type CompetitorEvidence = z.infer<typeof competitorEvidenceSchema>;

export const competitorCapabilitySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    status: competitorCapabilityStatusSchema,
    evidence: z.array(competitorEvidenceSchema).max(10).default([]),
  })
  .strict();
export type CompetitorCapability = z.infer<typeof competitorCapabilitySchema>;

export const competitorPricingSchema = z
  .object({
    label: z.string().trim().min(1).max(200),
    amount: z.number().finite().nullable().default(null),
    currency: z.string().trim().min(1).max(8).nullable().default(null),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
    retrievedAt: timestampSchema.nullable().default(null),
  })
  .strict();
export type CompetitorPricing = z.infer<typeof competitorPricingSchema>;

export const competitorProfileSchema = z
  .object({
    company: z.string().trim().min(1).max(200),
    product: z.string().trim().min(1).max(300).nullable().default(null),
    website: z.string().trim().min(1).max(500).nullable().default(null),
    targetAudience: z.string().trim().min(1).max(1000).nullable().default(null),
    positioning: z.string().trim().min(1).max(1000).nullable().default(null),
    capabilities: z.array(competitorCapabilitySchema).max(30).default([]),
    pricing: z.array(competitorPricingSchema).max(20).default([]),
    integrations: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    strengths: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    weaknesses: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    sourceIds: z.array(idSchema).max(20).default([]),
    lastVerifiedAt: timestampSchema.nullable().default(null),
  })
  .strict();
export type CompetitorProfile = z.infer<typeof competitorProfileSchema>;

export const competitorReportSchema = z
  .object({
    profiles: z.array(competitorProfileSchema).max(20).default([]),
    generatedAt: timestampSchema,
  })
  .strict();
export type CompetitorReport = z.infer<typeof competitorReportSchema>;

export const generateCompetitorAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCompetitorAnalysisRequestInput = z.infer<
  typeof generateCompetitorAnalysisRequestSchema
>;

/** Persisted competitor analysis snapshot (3.5.10 `research_analyses` row). */
export const competitorAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("COMPETITOR"),
    runId: idSchema.nullable(),
    report: competitorReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CompetitorAnalysisDto = z.infer<typeof competitorAnalysisDtoSchema>;

/** On-demand snapshot diff = lean product-update monitoring (3.5.10). */
export const competitorCompareSchema = z
  .object({
    fromId: idSchema,
    toId: idSchema,
    profilesAdded: z.array(z.string().min(1)).default([]),
    profilesRemoved: z.array(z.string().min(1)).default([]),
    capabilityChanges: z
      .array(
        z
          .object({
            company: z.string().min(1),
            capability: z.string().min(1),
            from: competitorCapabilityStatusSchema.nullable(),
            to: competitorCapabilityStatusSchema.nullable(),
          })
          .strict(),
      )
      .default([]),
    pricingChanges: z
      .array(
        z
          .object({
            company: z.string().min(1),
            label: z.string().min(1),
            fromAmount: z.number().finite().nullable(),
            toAmount: z.number().finite().nullable(),
            fromCurrency: z.string().nullable(),
            toCurrency: z.string().nullable(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
export type CompetitorCompare = z.infer<typeof competitorCompareSchema>;

// ---------------------------------------------------------------------------
// 3.5.11: Customer Research Engine. Themes link to verbatim customer quotes;
// supporting-observation counts are recomputed server-side from valid claim
// links; participant names survive only when a source actually attributes
// them (participants are never fabricated); small samples carry an explicit
// generalization warning instead of market-wide claims.
// ---------------------------------------------------------------------------

export const customerSentimentSchema = z.enum(["POSITIVE", "NEGATIVE", "MIXED", "NEUTRAL"]);
export type CustomerSentiment = z.infer<typeof customerSentimentSchema>;

export const customerQuoteSchema = z
  .object({
    claimId: idSchema,
    quote: z.string().trim().min(1).max(1000),
    sourceId: idSchema,
    participantName: z.string().trim().min(1).max(200).nullable().default(null),
  })
  .strict();
export type CustomerQuote = z.infer<typeof customerQuoteSchema>;

export const customerThemeSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    statement: z.string().trim().min(1).max(1000),
    sentiment: customerSentimentSchema,
    claimIds: z.array(idSchema).max(20).default([]),
    /** Server-recomputed distinct valid claim count; gateway values ignored. */
    supportingObservations: z.number().int().min(0).default(0),
    quotes: z.array(customerQuoteSchema).max(10).default([]),
  })
  .strict();
export type CustomerTheme = z.infer<typeof customerThemeSchema>;

export const customerSectionItemSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(20).default([]),
  })
  .strict();
export type CustomerSectionItem = z.infer<typeof customerSectionItemSchema>;

export const customerSegmentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    claimIds: z.array(idSchema).max(20).default([]),
    sentiment: customerSentimentSchema,
  })
  .strict();
export type CustomerSegment = z.infer<typeof customerSegmentSchema>;

export const customerGapSchema = z
  .object({
    area: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(20).default([]),
    /** Server-recomputed from valid claimIds. */
    observations: z.number().int().min(0).default(0),
  })
  .strict();
export type CustomerGap = z.infer<typeof customerGapSchema>;

export const customerReportSchema = z
  .object({
    /** Server-computed from the catalogued evidence; gateway values ignored. */
    sampleSize: z
      .object({
        sources: z.number().int().min(0),
        claims: z.number().int().min(0),
        participantsReported: z.number().int().min(0),
      })
      .strict(),
    themes: z.array(customerThemeSchema).max(20).default([]),
    painPoints: z.array(customerSectionItemSchema).max(20).default([]),
    jobsToBeDone: z.array(customerSectionItemSchema).max(20).default([]),
    segments: z.array(customerSegmentSchema).max(20).default([]),
    contradictions: z.array(customerSectionItemSchema).max(20).default([]),
    gaps: z.array(customerGapSchema).max(20).default([]),
    generalizationWarning: z.string().trim().min(1).max(1000).nullable().default(null),
    generatedAt: timestampSchema,
  })
  .strict();
export type CustomerReport = z.infer<typeof customerReportSchema>;

export const generateCustomerAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCustomerAnalysisRequestInput = z.infer<
  typeof generateCustomerAnalysisRequestSchema
>;

/** Persisted customer analysis snapshot (3.5.11 `research_analyses` row). */
export const customerAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("CUSTOMER"),
    runId: idSchema.nullable(),
    report: customerReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CustomerAnalysisDto = z.infer<typeof customerAnalysisDtoSchema>;

// ---------------------------------------------------------------------------
// 3.5.12: Product Opportunity Engine. Every recommended opportunity must
// pass a server-side gate (valid evidence, assumptions, risks, validation
// experiments). Evidence strength and prioritization scores are computed
// deterministically by the server from typed inputs whose origin
// (AI_PROPOSED vs HUMAN_ENTERED) is preserved and displayed — inferred
// scores are never presented as human judgments.
// ---------------------------------------------------------------------------

export const opportunityScoreFrameworkSchema = z.enum(["RICE", "ICE", "CUSTOM"]);
export type OpportunityScoreFramework = z.infer<typeof opportunityScoreFrameworkSchema>;

export const opportunityScoreInputOriginSchema = z.enum(["AI_PROPOSED", "HUMAN_ENTERED"]);
export type OpportunityScoreInputOrigin = z.infer<typeof opportunityScoreInputOriginSchema>;

export const opportunityScoreInputSchema = z
  .object({
    key: z.string().trim().min(1).max(50),
    value: z.number().finite(),
    origin: opportunityScoreInputOriginSchema,
  })
  .strict();
export type OpportunityScoreInput = z.infer<typeof opportunityScoreInputSchema>;

export const opportunityScoreInputsSchema = z
  .object({
    framework: opportunityScoreFrameworkSchema,
    inputs: z.array(opportunityScoreInputSchema).max(8).default([]),
  })
  .strict();
export type OpportunityScoreInputs = z.infer<typeof opportunityScoreInputsSchema>;

export const opportunityAssumptionSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimId: idSchema.nullable().default(null),
  })
  .strict();
export type OpportunityAssumption = z.infer<typeof opportunityAssumptionSchema>;

export const opportunityExperimentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    hypothesis: z.string().trim().min(1).max(1000),
    metric: z.string().trim().min(1).max(200),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type OpportunityExperiment = z.infer<typeof opportunityExperimentSchema>;

export const opportunityEvidenceStrengthSchema = z
  .object({
    /** Server-computed 0–100 from linked claim statuses. */
    score: z.number().min(0).max(100),
    supportingClaims: z.number().int().min(0),
    contradictingClaims: z.number().int().min(0),
  })
  .strict();
export type OpportunityEvidenceStrength = z.infer<typeof opportunityEvidenceStrengthSchema>;

export const opportunitySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    problem: z.string().trim().min(1).max(1000),
    targetSegment: z.string().trim().min(1).max(300),
    claimIds: z.array(idSchema).max(20).default([]),
    alternatives: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
    solutionDirection: z.string().trim().min(1).max(1000),
    differentiationHypothesis: z.string().trim().min(1).max(1000),
    assumptions: z.array(opportunityAssumptionSchema).max(10).default([]),
    risks: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
    validationExperiments: z.array(opportunityExperimentSchema).max(10).default([]),
    feasibility: z
      .object({
        notes: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
        claimIds: z.array(idSchema).max(10).default([]),
      })
      .strict(),
    evidenceStrength: opportunityEvidenceStrengthSchema,
    scoreInputs: opportunityScoreInputsSchema,
    /** Server-computed from scoreInputs; null when required inputs are missing. */
    score: z.number().finite().nullable().default(null),
  })
  .strict();
export type Opportunity = z.infer<typeof opportunitySchema>;

export const opportunityReportSchema = z
  .object({
    opportunities: z.array(opportunitySchema).max(20).default([]),
    /** Server-counted opportunities dropped by the evidence/gate validation. */
    droppedCount: z.number().int().min(0).default(0),
    generatedAt: timestampSchema,
  })
  .strict();
export type OpportunityReport = z.infer<typeof opportunityReportSchema>;

export const generateOpportunityAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
    framework: opportunityScoreFrameworkSchema.optional(),
    humanScores: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            inputs: z
              .array(
                z
                  .object({
                    key: z.string().trim().min(1).max(50),
                    value: z.number().finite(),
                  })
                  .strict(),
              )
              .max(8),
          })
          .strict(),
      )
      .max(20)
      .optional(),
  })
  .strict();
export type GenerateOpportunityAnalysisRequestInput = z.infer<
  typeof generateOpportunityAnalysisRequestSchema
>;

/** Persisted opportunity analysis snapshot (3.5.12 `research_analyses` row). */
export const opportunityAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("OPPORTUNITY"),
    runId: idSchema.nullable(),
    report: opportunityReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type OpportunityAnalysisDto = z.infer<typeof opportunityAnalysisDtoSchema>;

// ---------------------------------------------------------------------------
// 3.5.13: Technical Feasibility Research contracts. Options x criteria
// comparison matrix with claim-grounded assessments. Uncertainties without
// supporting evidence are forced to require a benchmark server-side, and a
// recommendation must name a real option with valid claim support.
// ---------------------------------------------------------------------------

export const technicalWorkloadOriginSchema = z.enum(["CLAIM", "ASSUMPTION"]);
export type TechnicalWorkloadOrigin = z.infer<typeof technicalWorkloadOriginSchema>;

export const technicalWorkloadAssumptionSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    origin: technicalWorkloadOriginSchema,
    claimId: idSchema.nullable().default(null),
  })
  .strict();
export type TechnicalWorkloadAssumption = z.infer<typeof technicalWorkloadAssumptionSchema>;

export const technicalCriterionSchema = z
  .object({
    criterion: z.string().trim().min(1).max(300),
    assessment: z.string().trim().min(1).max(1000),
    operationalComplexity: z.string().trim().min(1).max(300),
    licensingNotes: z.string().trim().min(1).max(500),
    securityNotes: z.string().trim().min(1).max(500),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalCriterion = z.infer<typeof technicalCriterionSchema>;

export const technicalCostEstimateSchema = z
  .object({
    label: z.string().trim().min(1).max(300),
    amount: z.number().finite().min(0),
    currency: z.string().trim().min(1).max(10),
    basis: z.string().trim().min(1).max(500),
  })
  .strict();
export type TechnicalCostEstimate = z.infer<typeof technicalCostEstimateSchema>;

export const technicalOptionSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    summary: z.string().trim().min(1).max(2000),
    criteria: z.array(technicalCriterionSchema).max(20).default([]),
    costEstimates: z.array(technicalCostEstimateSchema).max(10).default([]),
  })
  .strict();
export type TechnicalOption = z.infer<typeof technicalOptionSchema>;

export const technicalUncertaintySchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    /** Server-forced true when no supporting claim exists. */
    requiresBenchmark: z.boolean().default(false),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalUncertainty = z.infer<typeof technicalUncertaintySchema>;

export const technicalBenchmarkSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    setup: z.string().trim().min(1).max(1000),
    measures: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalBenchmark = z.infer<typeof technicalBenchmarkSchema>;

export const technicalRecommendationSchema = z
  .object({
    optionName: z.string().trim().min(1).max(200),
    rationale: z.string().trim().min(1).max(2000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalRecommendation = z.infer<typeof technicalRecommendationSchema>;

export const technicalReportSchema = z
  .object({
    workloadAssumptions: z.array(technicalWorkloadAssumptionSchema).max(20).default([]),
    options: z.array(technicalOptionSchema).max(10).default([]),
    uncertainties: z.array(technicalUncertaintySchema).max(20).default([]),
    benchmarks: z.array(technicalBenchmarkSchema).max(10).default([]),
    recommendation: technicalRecommendationSchema.nullable().default(null),
    generatedAt: timestampSchema,
  })
  .strict();
export type TechnicalReport = z.infer<typeof technicalReportSchema>;

export const generateTechnicalAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateTechnicalAnalysisRequestInput = z.infer<
  typeof generateTechnicalAnalysisRequestSchema
>;

/** Persisted technical analysis snapshot (3.5.13 `research_analyses` row). */
export const technicalAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("TECHNICAL"),
    runId: idSchema.nullable(),
    report: technicalReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type TechnicalAnalysisDto = z.infer<typeof technicalAnalysisDtoSchema>;

// ---------------------------------------------------------------------------
// 3.5.14: Research Verification Engine contracts. Fully deterministic — no
// model is involved. Every claim and finding is re-checked against the
// evidence substrate: citation exists, quote matches the cited source,
// numeric tokens appear in the source, source freshness, contradiction.
// ---------------------------------------------------------------------------

export const researchVerificationStatusSchema = z.enum([
  "VERIFIED",
  "PARTIALLY_SUPPORTED",
  "CONFLICTING",
  "UNSUPPORTED",
  "REQUIRES_REVIEW",
]);
export type ResearchVerificationStatus = z.infer<typeof researchVerificationStatusSchema>;

export const verificationCheckKindSchema = z.enum([
  "CITATION_EXISTS",
  "QUOTE_MATCH",
  "NUMERIC_MATCH",
  "FRESHNESS",
  "CONTRADICTION",
]);
export type VerificationCheckKind = z.infer<typeof verificationCheckKindSchema>;

export const verificationCheckOutcomeSchema = z.enum(["PASS", "FAIL", "WARN"]);
export type VerificationCheckOutcome = z.infer<typeof verificationCheckOutcomeSchema>;

export const verificationCheckSchema = z
  .object({
    kind: verificationCheckKindSchema,
    outcome: verificationCheckOutcomeSchema,
    detail: z.string().trim().min(1).max(1000),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
  })
  .strict();
export type VerificationCheck = z.infer<typeof verificationCheckSchema>;

export const verificationSubjectTypeSchema = z.enum(["CLAIM", "FINDING"]);
export type VerificationSubjectType = z.infer<typeof verificationSubjectTypeSchema>;

export const verificationResultSchema = z
  .object({
    subjectType: verificationSubjectTypeSchema,
    subjectId: idSchema,
    status: researchVerificationStatusSchema,
    checks: z.array(verificationCheckSchema).max(50).default([]),
    summary: z.string().trim().min(1).max(1000),
  })
  .strict();
export type VerificationResult = z.infer<typeof verificationResultSchema>;

export const verificationReportSchema = z
  .object({
    scope: z
      .object({
        claimsChecked: z.number().int().min(0),
        findingsChecked: z.number().int().min(0),
      })
      .strict(),
    results: z.array(verificationResultSchema).max(500).default([]),
    counts: z
      .object({
        VERIFIED: z.number().int().min(0),
        PARTIALLY_SUPPORTED: z.number().int().min(0),
        CONFLICTING: z.number().int().min(0),
        UNSUPPORTED: z.number().int().min(0),
        REQUIRES_REVIEW: z.number().int().min(0),
      })
      .strict(),
    generatedAt: timestampSchema,
  })
  .strict();
export type VerificationReport = z.infer<typeof verificationReportSchema>;

export const generateVerificationRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateVerificationRequestInput = z.infer<typeof generateVerificationRequestSchema>;

/** Persisted verification snapshot (3.5.14 `research_analyses` row). */
export const verificationAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("VERIFICATION"),
    runId: idSchema.nullable(),
    report: verificationReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type VerificationAnalysisDto = z.infer<typeof verificationAnalysisDtoSchema>;

// ---------------------------------------------------------------------------
// 3.5.15: Research Critic & Challenge Agent contracts. Deterministic
// detectors seed the challenges; a gateway pass may phrase additional ones,
// but validation keeps only challenges whose evidence claims exist in the
// session and whose target exists. Zero challenges is never an approval —
// coverage stats and an explicit summary are always carried.
// ---------------------------------------------------------------------------

export const criticChallengeKindSchema = z.enum([
  "UNSUPPORTED_ASSUMPTION",
  "CONTRADICTORY_EVIDENCE",
  "ALTERNATIVE_EXPLANATION",
  "WEAK_MARKET_GAP",
  "SELECTION_BIAS",
  "MISSING_COMPETITOR",
  "RANKING_CHALLENGE",
  "OVERGENERALIZATION",
]);
export type CriticChallengeKind = z.infer<typeof criticChallengeKindSchema>;

export const criticTargetTypeSchema = z.enum([
  "FINDING",
  "CLAIM",
  "OPPORTUNITY",
  "MARKET_ANALYSIS",
  "COMPETITOR_ANALYSIS",
  "SESSION",
]);
export type CriticTargetType = z.infer<typeof criticTargetTypeSchema>;

export const criticSeveritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);
export type CriticSeverity = z.infer<typeof criticSeveritySchema>;

export const criticChallengeSchema = z
  .object({
    kind: criticChallengeKindSchema,
    targetType: criticTargetTypeSchema,
    targetId: idSchema.nullable().default(null),
    statement: z.string().trim().min(1).max(1500),
    evidenceClaimIds: z.array(idSchema).max(20).default([]),
    severity: criticSeveritySchema,
    recommendedExperiment: z.string().trim().min(1).max(1000).nullable().default(null),
  })
  .strict();
export type CriticChallenge = z.infer<typeof criticChallengeSchema>;

export const criticReportSchema = z
  .object({
    coverage: z
      .object({
        claimsExamined: z.number().int().min(0),
        findingsExamined: z.number().int().min(0),
        analysesExamined: z.number().int().min(0),
        /** Share (0-1) of examined claims that are UNVERIFIED or OUTDATED. */
        unsupportedShare: z.number().min(0).max(1),
        smallSample: z.boolean(),
      })
      .strict(),
    challenges: z.array(criticChallengeSchema).max(100).default([]),
    /** Explicit reading of the result; never an approval stamp. */
    summary: z.string().trim().min(1).max(1000),
    generatedAt: timestampSchema,
  })
  .strict();
export type CriticReport = z.infer<typeof criticReportSchema>;

export const generateCriticRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCriticRequestInput = z.infer<typeof generateCriticRequestSchema>;

/** Persisted critic snapshot (3.5.15 `research_analyses` row). */
export const criticAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("CRITIC"),
    runId: idSchema.nullable(),
    report: criticReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CriticAnalysisDto = z.infer<typeof criticAnalysisDtoSchema>;

export interface ResearchService {
  create(context: ResearchActorContext, input: CreateResearchInput): Promise<ResearchSessionDto>;
  plan(context: ResearchActorContext, sessionId: string): Promise<ResearchPlan>;
  execute(
    context: ResearchActorContext,
    sessionId: string,
    options?: ResearchExecutionOptions,
  ): Promise<ResearchRunDto>;
  getSources(context: ResearchActorContext, sessionId: string): Promise<ResearchSource[]>;
  getFindings(context: ResearchActorContext, sessionId: string): Promise<ResearchFinding[]>;
  generateReport(context: ResearchActorContext, sessionId: string): Promise<{ documentId: string }>;
  cancel(context: ResearchActorContext, runId: string): Promise<ResearchRunDto>;
}
