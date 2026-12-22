import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

// Stage 3.8.1/3.8.2: Requirements domain contracts.
// Canonical identity lives on the ProductEntity row (type REQUIREMENT);
// the payload extension in product-brain.ts carries these fields. The
// Requirements domain owns lifecycle/hierarchy/criteria/quality rules.

export const requirementTypeSchema = z.enum([
  "BUSINESS",
  "USER",
  "FUNCTIONAL",
  "NONFUNCTIONAL",
  "TECHNICAL_CONSTRAINT",
  "COMPLIANCE",
  "INTEGRATION",
  "DATA",
]);
export type RequirementType = z.infer<typeof requirementTypeSchema>;

export const requirementLifecycleSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SUPERSEDED",
  "ARCHIVED",
]);
export type RequirementLifecycle = z.infer<typeof requirementLifecycleSchema>;

/** Legal lifecycle moves (3.8.15). ARCHIVED is terminal-ish: restore returns to DRAFT. */
export const REQUIREMENT_LIFECYCLE_TRANSITIONS: Record<
  RequirementLifecycle,
  RequirementLifecycle[]
> = {
  DRAFT: ["SUBMITTED", "ARCHIVED"],
  SUBMITTED: ["IN_REVIEW", "ARCHIVED"],
  IN_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "ARCHIVED"],
  CHANGES_REQUESTED: ["SUBMITTED", "ARCHIVED"],
  APPROVED: ["SUPERSEDED", "ARCHIVED"],
  SUPERSEDED: ["ARCHIVED"],
  ARCHIVED: ["DRAFT"],
};

export const requirementScopeSchema = z.enum([
  "IN_SCOPE",
  "OUT_OF_SCOPE",
  "CANDIDATE",
  "DEFERRED",
  "UNDER_REVIEW",
]);
export type RequirementScope = z.infer<typeof requirementScopeSchema>;

export const requirementPrioritySchema = z.enum(["MUST", "SHOULD", "COULD", "WONT"]);
export type RequirementPriority = z.infer<typeof requirementPrioritySchema>;

/**
 * 3.8.13 prioritization. MoSCoW is the priority enum itself
 * (MUST/SHOULD/COULD/WONT); these optional models sit alongside it.
 * `score` is server-computed from the inputs: RICE = reach*impact*confidence/effort,
 * ICE = impact*confidence*ease, IMPACT_EFFORT = impact/effort, CUSTOM = customScore.
 * confidence is 0..1; impact/ease are 0..10 team-chosen scales.
 */
export const prioritizationMethodSchema = z.enum(["RICE", "ICE", "IMPACT_EFFORT", "CUSTOM"]);
export type PrioritizationMethod = z.infer<typeof prioritizationMethodSchema>;

export const prioritizationSchema = z
  .object({
    method: prioritizationMethodSchema,
    reach: z.number().min(0).max(1_000_000).optional(),
    impact: z.number().min(0).max(10).optional(),
    confidence: z.number().min(0).max(1).optional(),
    effort: z.number().positive().max(10_000).optional(),
    ease: z.number().min(0).max(10).optional(),
    customScore: z.number().min(0).max(1_000_000).optional(),
    score: z.number().min(0).max(1_000_000).optional(),
    explanation: z.string().trim().max(2000).optional(),
  })
  .strict();
export type Prioritization = z.infer<typeof prioritizationSchema>;
export const prioritizationInputSchema = prioritizationSchema.omit({ score: true });
export type PrioritizationInput = z.infer<typeof prioritizationInputSchema>;

export const verificationMethodSchema = z.enum(["TEST", "INSPECTION", "ANALYSIS", "DEMONSTRATION"]);
export type VerificationMethod = z.infer<typeof verificationMethodSchema>;

export const requirementRiskLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type RequirementRiskLevel = z.infer<typeof requirementRiskLevelSchema>;

/** How the requirement entered the system (3.8.4): stated, inferred, or suggested. */
export const requirementOriginSchema = z.enum(["EXPLICIT", "INFERRED", "SUGGESTED"]);
export type RequirementOrigin = z.infer<typeof requirementOriginSchema>;

export const acceptanceCriterionSchema = z
  .object({
    id: idSchema,
    format: z.enum(["GIVEN_WHEN_THEN", "CHECKLIST"]),
    text: z.string().trim().min(1).max(2000),
    status: z.enum(["PENDING", "MET", "WAIVED"]).optional(),
    verificationMethod: verificationMethodSchema.optional(),
  })
  .strict();
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>;

const shortText = z.string().trim().min(1).max(300);
const optionalText = z.string().trim().max(4000);

export const requirementDtoSchema = z.object({
  id: idSchema,
  key: z.string(),
  workspaceId: idSchema,
  projectId: idSchema,
  title: shortText,
  description: z.string(),
  reqType: requirementTypeSchema,
  lifecycle: requirementLifecycleSchema,
  priority: requirementPrioritySchema.optional(),
  scope: requirementScopeSchema,
  prioritization: prioritizationSchema.optional(),
  parentId: idSchema.nullable(),
  rationale: z.string().nullable(),
  businessObjective: z.string().nullable(),
  targetUser: z.string().nullable(),
  ownerId: idSchema.nullable(),
  assignedReviewerId: idSchema.nullable(),
  releaseTarget: z.string().nullable(),
  riskLevel: requirementRiskLevelSchema.optional(),
  verificationMethod: verificationMethodSchema.optional(),
  openQuestions: z.array(z.string()),
  origin: requirementOriginSchema,
  criteriaException: z.boolean(),
  acceptanceCriteria: z.array(acceptanceCriterionSchema),
  entityStatus: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
  version: z.number().int().min(1),
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type RequirementDto = z.infer<typeof requirementDtoSchema>;

export const createRequirementInputSchema = z
  .object({
    title: shortText,
    description: z.string().trim().min(1).max(4000),
    reqType: requirementTypeSchema.optional(),
    priority: requirementPrioritySchema.optional(),
    scope: requirementScopeSchema.optional(),
    prioritization: prioritizationInputSchema.optional(),
    parentId: idSchema.nullable().optional(),
    rationale: optionalText.optional(),
    businessObjective: optionalText.optional(),
    targetUser: z.string().trim().max(300).optional(),
    ownerId: idSchema.nullable().optional(),
    releaseTarget: z.string().trim().max(120).optional(),
    riskLevel: requirementRiskLevelSchema.optional(),
    verificationMethod: verificationMethodSchema.optional(),
    openQuestions: z.array(z.string().trim().min(1).max(500)).max(24).optional(),
    origin: requirementOriginSchema.optional(),
    criteriaException: z.boolean().optional(),
    acceptanceCriteria: z
      .array(acceptanceCriterionSchema.omit({ id: true }).extend({ id: idSchema.optional() }))
      .max(50)
      .optional(),
  })
  .strict();
export type CreateRequirementInput = z.infer<typeof createRequirementInputSchema>;

export const updateRequirementInputSchema = z
  .object({
    title: shortText.optional(),
    description: z.string().trim().min(1).max(4000).optional(),
    reqType: requirementTypeSchema.optional(),
    lifecycle: requirementLifecycleSchema.optional(),
    priority: requirementPrioritySchema.nullable().optional(),
    scope: requirementScopeSchema.optional(),
    prioritization: prioritizationInputSchema.nullable().optional(),
    parentId: idSchema.nullable().optional(),
    rationale: optionalText.nullable().optional(),
    businessObjective: optionalText.nullable().optional(),
    targetUser: z.string().trim().max(300).nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    assignedReviewerId: idSchema.nullable().optional(),
    releaseTarget: z.string().trim().max(120).nullable().optional(),
    riskLevel: requirementRiskLevelSchema.nullable().optional(),
    verificationMethod: verificationMethodSchema.nullable().optional(),
    openQuestions: z.array(z.string().trim().min(1).max(500)).max(24).optional(),
    origin: requirementOriginSchema.optional(),
    criteriaException: z.boolean().optional(),
    acceptanceCriteria: z.array(acceptanceCriterionSchema).max(50).optional(),
    changeReason: z.string().trim().max(500).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateRequirementInput = z.infer<typeof updateRequirementInputSchema>;

export const requirementListQuerySchema = z.object({
  lifecycle: requirementLifecycleSchema.optional(),
  reqType: requirementTypeSchema.optional(),
  scope: requirementScopeSchema.optional(),
  search: z.string().trim().max(300).optional(),
});
export type RequirementListQuery = z.infer<typeof requirementListQuerySchema>;

/** Immutable revision summary (3.8.16); full snapshot served by the history endpoint. */
export const requirementRevisionSummarySchema = z.object({
  id: idSchema,
  requirementId: idSchema,
  version: z.number().int().min(1),
  changeReason: z.string().nullable(),
  createdById: idSchema.nullable(),
  createdAt: timestampSchema,
});
export type RequirementRevisionSummary = z.infer<typeof requirementRevisionSummarySchema>;

// ---- 3.8.13 scope warnings & bulk prioritization ----

/** In-scope (or MUST) requirement depending on an out-of-scope/deferred/candidate one. */
export const scopeWarningSchema = z
  .object({
    requirementId: idSchema,
    requirementKey: z.string(),
    requirementTitle: z.string(),
    requirementScope: requirementScopeSchema,
    dependsOnId: idSchema,
    dependsOnKey: z.string(),
    dependsOnTitle: z.string(),
    dependsOnScope: requirementScopeSchema,
    severity: z.enum(["ERROR", "WARNING"]),
    message: z.string(),
  })
  .strict();
export type ScopeWarning = z.infer<typeof scopeWarningSchema>;

export const bulkPrioritizeInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: idSchema,
            scope: requirementScopeSchema.optional(),
            priority: requirementPrioritySchema.nullable().optional(),
            prioritization: prioritizationInputSchema.nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type BulkPrioritizeInput = z.infer<typeof bulkPrioritizeInputSchema>;

export const bulkPrioritizeResultSchema = z
  .object({
    updated: z.array(requirementDtoSchema),
    skipped: z.array(z.object({ id: idSchema, reason: z.string() }).strict()),
  })
  .strict();
export type BulkPrioritizeResult = z.infer<typeof bulkPrioritizeResultSchema>;
