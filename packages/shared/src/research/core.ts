import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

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
