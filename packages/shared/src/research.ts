import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { toolNameSchema } from "./agent.js";

// Stage 3.5.1: AI Research Studio contracts (architecture gate).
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

/** Session lifecycle. A plan needs human approval before any run starts. */
export const researchSessionStatusSchema = z.enum([
  "DRAFT",
  "PLAN_READY",
  "APPROVED",
  "RUNNING",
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
    question: z.string().trim().min(1).max(4000),
    capability: researchCapabilitySchema,
    depth: researchDepthSchema.default("standard"),
    /** Stated research boundaries the user gives (what is in or out of scope). */
    scope: z.string().trim().max(2000).optional(),
    limits: researchLimitsSchema.partial().optional(),
  })
  .strict();
export type CreateResearchInput = z.infer<typeof createResearchInputSchema>;

export const researchPlanStepSchema = z
  .object({
    id: idSchema,
    objective: z.string().trim().min(1).max(500),
    capability: researchCapabilitySchema,
    /** Existing tool registry names only (Stage 2.6/3.2.8/3.2.10/3.4.8). */
    requiredTools: z.array(toolNameSchema).max(20),
    expectedOutput: z.string().trim().min(1).max(500),
    completionCondition: z.string().trim().min(1).max(500),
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
  })
  .strict();
export type ResearchPlan = z.infer<typeof researchPlanSchema>;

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

export const researchSourceSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  kind: researchSourceKindSchema,
  url: z.string().url().nullable(),
  title: z.string().min(1).max(300),
  publisher: z.string().max(200).nullable(),
  publishedAt: timestampSchema.nullable(),
  retrievedAt: timestampSchema,
  /** SHA-256 of the captured text; proves what was stored was reviewed. */
  contentHash: z.string().min(16).max(128),
  trust: researchTrustSchema,
  /** Knowledge chunk/source row id when the source is indexed evidence. */
  knowledgeSourceId: z.string().nullable(),
});
export type ResearchSource = z.infer<typeof researchSourceSchema>;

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
  notes: z.string().max(2000).nullable(),
  createdAt: timestampSchema,
});
export type ResearchFinding = z.infer<typeof researchFindingSchema>;

export const researchSessionDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema,
  title: z.string().min(1),
  question: z.string().min(1),
  capability: researchCapabilitySchema,
  depth: researchDepthSchema,
  status: researchSessionStatusSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchSessionDto = z.infer<typeof researchSessionDtoSchema>;

export const researchRunDtoSchema = z.object({
  id: idSchema,
  sessionId: idSchema,
  status: z.enum(["QUEUED", "RUNNING", "COMPLETED", "FAILED", "CANCELLED"]),
  limits: researchLimitsSchema,
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
});
export type ResearchRunDto = z.infer<typeof researchRunDtoSchema>;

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
 * 3.5.1.2 service contract. Implementation lands in later subphases and
 * delegates to existing services; no parallel agent runtime is built.
 * - create -> ResearchSession row (3.5.3)
 * - plan -> AiGateway structured call, stores a reviewable plan (3.5.4)
 * - execute -> Agent Runtime run from an APPROVED plan (3.5.8)
 * - getSources / getFindings -> stored repository rows (3.5.7)
 * - generateReport -> Document Studio via DocumentsService (3.5.16/3.5.18)
 * - cancel -> AgentService.cancelRun with run limits respected
 */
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
