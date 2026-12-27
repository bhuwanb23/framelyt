import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import {
  decisionAlternativeSchema,
  decisionCaptureClassificationSchema,
  decisionCaptureSourceSchema,
  decisionCategorySchema,
  decisionKeySchema,
  decisionLifecycleStatusSchema,
  decisionRationaleSectionsSchema,
} from "./decisions/core.js";
import {
  acceptanceCriterionSchema,
  prioritizationSchema,
  requirementLifecycleSchema,
  requirementOriginSchema,
  requirementRiskLevelSchema,
  requirementScopeSchema,
  requirementTypeSchema,
  verificationMethodSchema,
} from "./requirements/core.js";
import {
  dateConfidenceSchema,
  estimateUnitSchema,
  nowNextLaterSchema,
  readinessCriterionSchema,
  roadmapItemStatusSchema,
  roadmapItemTypeSchema,
  roadmapLifecycleStatusSchema,
  roadmapLineageSchema,
  roadmapPlanningHorizonSchema,
  roadmapTaskRefSchema,
} from "./roadmaps/core.js";
import { roadmapPrioritizationSchema } from "./roadmaps/prioritization.js";
import { presentationPayloadSchema, slidePayloadSchema } from "./presentations/deck.js";

// Phase 2.2: Product Brain contracts.
// One common identity for every knowledge type. Strict per-type payloads in code.
// A requirement and a metric do not share fields: unknown fields fail validation.

const shortText = z.string().trim().min(1).max(300);
const longText = z.string().trim().min(1).max(4000);
const optionalText = z.string().trim().max(4000).optional();

export const productEntityTypeSchema = z.enum([
  "PRODUCT",
  "SOURCE",
  "INSIGHT",
  "OPPORTUNITY",
  "GOAL",
  "REQUIREMENT",
  "FEATURE",
  "DECISION",
  "TASK",
  "MILESTONE",
  "METRIC",
  "ASSUMPTION",
  "RISK",
  "ROADMAP",
  "ROADMAP_ITEM",
  "PRESENTATION",
  "SLIDE",
]);
export type ProductEntityType = z.infer<typeof productEntityTypeSchema>;

export const entityStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);
export type EntityStatus = z.infer<typeof entityStatusSchema>;

export const verificationStatusSchema = z.enum([
  "SUPPORTED",
  "UNVERIFIED",
  "CONTRADICTED",
  "STALE",
]);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

// ---- Per-type payloads (2.2.2). Strict: extra fields are rejected. ----

export const productPayloadSchema = z
  .object({
    summary: optionalText,
    targetUsers: z.array(shortText).max(20).optional(),
  })
  .strict();
export const sourcePayloadSchema = z
  .object({
    kind: z.enum(["INTERVIEW", "SURVEY", "DOCUMENT", "WEB", "DATA", "OTHER"]),
    url: z.string().url().max(1000).optional(),
    origin: optionalText,
  })
  .strict();
export const insightPayloadSchema = z.object({ evidenceSummary: longText }).strict();
export const opportunityPayloadSchema = z
  .object({ problem: longText, upside: optionalText })
  .strict();
export const goalPayloadSchema = z.object({ outcome: longText }).strict();
export const requirementPayloadSchema = z
  .object({
    statement: longText,
    priority: z.enum(["MUST", "SHOULD", "COULD", "WONT"]).optional(),
    // Stage 3.8.2 extension: all optional, backward-compatible with 2.x/3.7 rows.
    key: z.string().trim().min(1).max(24).optional(),
    reqType: requirementTypeSchema.optional(),
    lifecycle: requirementLifecycleSchema.optional(),
    scope: requirementScopeSchema.optional(),
    prioritization: prioritizationSchema.optional(),
    parentId: idSchema.nullable().optional(),
    rationale: optionalText.optional(),
    businessObjective: optionalText.optional(),
    targetUser: z.string().trim().max(300).optional(),
    ownerId: idSchema.nullable().optional(),
    assignedReviewerId: idSchema.nullable().optional(),
    releaseTarget: z.string().trim().max(120).optional(),
    riskLevel: requirementRiskLevelSchema.optional(),
    verificationMethod: verificationMethodSchema.optional(),
    openQuestions: z.array(z.string().trim().min(1).max(500)).max(24).optional(),
    origin: requirementOriginSchema.optional(),
    criteriaException: z.boolean().optional(),
    acceptanceCriteria: z.array(acceptanceCriterionSchema).max(50).optional(),
  })
  .strict();
export const featurePayloadSchema = z
  .object({ capability: longText, scope: optionalText })
  .strict();
export const decisionPayloadSchema = z
  .object({
    question: longText,
    choice: longText,
    rationale: optionalText,
    decisionStatus: z.enum(["PROPOSED", "ACCEPTED", "REJECTED", "SUPERSEDED"]).optional(),
    // Stage 3.11.2 hybrid extension (all optional; lifecycleStatus wins
    // over legacy decisionStatus at read time, ACCEPTED -> APPROVED).
    decisionKey: decisionKeySchema.optional(),
    category: decisionCategorySchema.optional(),
    lifecycleStatus: decisionLifecycleStatusSchema.optional(),
    description: z.string().trim().max(8000).optional(),
    selectedAlternativeId: idSchema.nullable().optional(),
    alternatives: z.array(decisionAlternativeSchema).max(20).optional(),
    rationaleSections: decisionRationaleSectionsSchema.optional(),
    assumptions: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
    ownerId: idSchema.nullable().optional(),
    reviewerId: idSchema.nullable().optional(),
    approvedBy: idSchema.nullable().optional(),
    reviewConditions: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
    reviewDueAt: timestampSchema.optional(),
    // Stage 3.11.4 capture provenance.
    captureSource: decisionCaptureSourceSchema.optional(),
    captureClassification: decisionCaptureClassificationSchema.optional(),
    captureSourceRef: z.string().trim().max(500).optional(),
  })
  .strict();
export const taskPayloadSchema = z
  .object({
    description: longText,
    assigneeId: idSchema.optional(),
    dueDate: timestampSchema.optional(),
  })
  .strict();
export const milestonePayloadSchema = z
  .object({ targetDate: timestampSchema, exitCriteria: optionalText })
  .strict();
// Stage 3.14.1/3.14.2: analytics domain enums (additive; the
// analytics contracts in analytics.ts re-export these).
export const metricCategorySchema = z.enum([
  "ACQUISITION",
  "ACTIVATION",
  "ENGAGEMENT",
  "RETENTION",
  "CONVERSION",
  "REVENUE",
  "CHURN",
  "FEATURE_ADOPTION",
  "SATISFACTION",
  "OPERATIONAL",
]);
export type MetricCategory = z.infer<typeof metricCategorySchema>;

export const metricAggregationSchema = z.enum([
  "SUM",
  "AVERAGE",
  "MIN",
  "MAX",
  "COUNT",
  "RATIO",
  "LAST",
  "PCT_CHANGE",
]);
export type MetricAggregation = z.infer<typeof metricAggregationSchema>;

export const metricTimeGrainSchema = z.enum(["HOUR", "DAY", "WEEK", "MONTH", "QUARTER"]);
export type MetricTimeGrain = z.infer<typeof metricTimeGrainSchema>;

export const metricMissingDataSchema = z.enum(["EXCLUDE", "ZERO", "CARRY_FORWARD", "NULL"]);
export type MetricMissingData = z.infer<typeof metricMissingDataSchema>;

export const metricSourceKindSchema = z.enum(["MANUAL", "IMPORT", "CONNECTOR", "COMPUTED"]);
export type MetricSourceKind = z.infer<typeof metricSourceKindSchema>;

export const metricPayloadSchema = z
  .object({
    metricName: shortText,
    definition: longText,
    baseline: z.number().optional(),
    target: z.number().optional(),
    unit: shortText.optional(),
    // Stage 3.14.2: analytics definition extensions (additive).
    description: longText.optional(),
    key: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]*$/, "metric key must be a lowercase snake_case slug")
      .max(64)
      .optional(),
    category: metricCategorySchema.optional(),
    numeratorDefinition: longText.optional(),
    denominatorDefinition: longText.optional(),
    aggregation: metricAggregationSchema.optional(),
    timeGrain: metricTimeGrainSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    populationDefinition: longText.optional(),
    missingDataBehavior: metricMissingDataSchema.optional(),
    sourceKind: metricSourceKindSchema.optional(),
    dependsOnMetricIds: z.array(idSchema).max(20).optional(),
    definitionVersion: z.number().int().min(1).optional(),
    // Stage 3.14.22: metric ownership (additive).
    ownerId: idSchema.nullable().optional(),
  })
  .strict();
export const assumptionPayloadSchema = z
  .object({ belief: longText, testPlan: optionalText })
  .strict();
export const riskPayloadSchema = z
  .object({
    riskStatement: longText,
    likelihood: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
    impact: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
    mitigation: optionalText,
  })
  .strict();

// Stage 3.9.2: roadmap container + planning item payloads. Item lifecycle
// (PROPOSED..CANCELLED) lives in payload.planningStatus; entity status mirrors
// DRAFT/ACTIVE/ARCHIVED. Dates are ISO timestamp strings.
export const roadmapPayloadSchema = z
  .object({
    description: optionalText.optional(),
    planningHorizon: roadmapPlanningHorizonSchema.optional(),
    lifecycleStatus: roadmapLifecycleStatusSchema.optional(),
    lineage: roadmapLineageSchema.optional(),
    ownerId: idSchema.nullable().optional(),
    templateKey: z.string().trim().max(80).optional(),
    // Stage 3.9.5: generation provenance + honesty markers set at apply time.
    assumptions: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    risks: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    missingInputs: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    hypothetical: z.boolean().optional(),
  })
  .strict();

export const roadmapItemPayloadSchema = z
  .object({
    roadmapId: idSchema,
    itemType: roadmapItemTypeSchema,
    parentId: idSchema.nullable().optional(),
    planningStatus: roadmapItemStatusSchema.optional(),
    priority: z.number().min(0).max(10000).optional(),
    startDate: timestampSchema.optional(),
    endDate: timestampSchema.optional(),
    estimateValue: z.number().min(0).max(100000).optional(),
    estimateUnit: estimateUnitSchema.optional(),
    ownerId: idSchema.nullable().optional(),
    description: optionalText.optional(),
    nowNextLater: nowNextLaterSchema.optional(),
    targetDate: timestampSchema.optional(),
    committedDate: timestampSchema.optional(),
    dateConfidence: dateConfidenceSchema.optional(),
    dateApproved: z.boolean().optional(),
    readinessCriteria: z.array(readinessCriterionSchema).max(50).optional(),
    prioritization: roadmapPrioritizationSchema.optional(),
    taskRefs: z.array(roadmapTaskRefSchema).max(50).optional(),
  })
  .strict();

export const entityPayloadSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PRODUCT"), payload: productPayloadSchema }),
  z.object({ type: z.literal("SOURCE"), payload: sourcePayloadSchema }),
  z.object({ type: z.literal("INSIGHT"), payload: insightPayloadSchema }),
  z.object({ type: z.literal("OPPORTUNITY"), payload: opportunityPayloadSchema }),
  z.object({ type: z.literal("GOAL"), payload: goalPayloadSchema }),
  z.object({ type: z.literal("REQUIREMENT"), payload: requirementPayloadSchema }),
  z.object({ type: z.literal("FEATURE"), payload: featurePayloadSchema }),
  z.object({ type: z.literal("DECISION"), payload: decisionPayloadSchema }),
  z.object({ type: z.literal("TASK"), payload: taskPayloadSchema }),
  z.object({ type: z.literal("MILESTONE"), payload: milestonePayloadSchema }),
  z.object({ type: z.literal("METRIC"), payload: metricPayloadSchema }),
  z.object({ type: z.literal("ASSUMPTION"), payload: assumptionPayloadSchema }),
  z.object({ type: z.literal("RISK"), payload: riskPayloadSchema }),
  z.object({ type: z.literal("ROADMAP"), payload: roadmapPayloadSchema }),
  z.object({ type: z.literal("ROADMAP_ITEM"), payload: roadmapItemPayloadSchema }),
  z.object({ type: z.literal("PRESENTATION"), payload: presentationPayloadSchema }),
  z.object({ type: z.literal("SLIDE"), payload: slidePayloadSchema }),
]);
export type EntityPayloadInput = z.infer<typeof entityPayloadSchema>;

/** Validate one payload against its type rules. Throws a ZodError the API filter turns into 400. */
export function parseEntityPayload(
  type: ProductEntityType,
  payload: unknown,
): Record<string, unknown> {
  const parsed = entityPayloadSchema.parse({ type, payload });
  return parsed.payload as Record<string, unknown>;
}

// ---- Source references (2.2.4) ----

export const createSourceReferenceSchema = z
  .object({
    sourceId: idSchema.optional(),
    sourceLocation: shortText,
    excerpt: z.string().trim().max(4000).optional(),
    verificationStatus: verificationStatusSchema.default("UNVERIFIED"),
    retrievedAt: timestampSchema.optional(),
  })
  .strict()
  .refine(
    (value) => value.verificationStatus !== "SUPPORTED" || (value.excerpt ?? "").trim().length > 0,
    {
      message: "SUPPORTED requires an evidence excerpt. A reference alone does not prove support.",
      path: ["excerpt"],
    },
  );
export type CreateSourceReferenceInput = z.infer<typeof createSourceReferenceSchema>;

export const updateSourceReferenceSchema = z
  .object({
    sourceLocation: shortText.optional(),
    excerpt: z.string().trim().max(4000).optional(),
    verificationStatus: verificationStatusSchema.optional(),
    retrievedAt: timestampSchema.optional(),
  })
  .strict();
export type UpdateSourceReferenceInput = z.infer<typeof updateSourceReferenceSchema>;

export const sourceReferenceDtoSchema = z.object({
  id: idSchema,
  entityId: idSchema,
  sourceId: idSchema.nullable(),
  sourceLocation: z.string(),
  excerpt: z.string().nullable(),
  verificationStatus: verificationStatusSchema,
  retrievedAt: timestampSchema.nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type SourceReferenceDto = z.infer<typeof sourceReferenceDtoSchema>;

// ---- Entity DTO and request bodies (2.2.2, 2.2.3, 2.2.6) ----

export const productEntityDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  projectId: idSchema,
  type: productEntityTypeSchema,
  title: shortText,
  status: entityStatusSchema,
  version: z.number().int().min(1),
  payload: z.record(z.string(), z.unknown()).default({}),
  createdBy: idSchema,
  updatedBy: idSchema,
  archivedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ProductEntityDto = z.infer<typeof productEntityDtoSchema>;

export const createEntitySchema = z
  .object({
    type: productEntityTypeSchema,
    title: shortText,
    status: entityStatusSchema.optional(),
    payload: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()
  .superRefine((value, ctx) => {
    const result = entityPayloadSchema.safeParse({ type: value.type, payload: value.payload });
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: "custom",
          path: ["payload", ...issue.path],
          message: issue.message,
        });
      }
    }
    if (value.status === "ARCHIVED") {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "New entities cannot start archived. Use DRAFT or ACTIVE.",
      });
    }
  });
export type CreateEntityInput = z.input<typeof createEntitySchema>;

export const updateEntitySchema = z
  .object({
    title: shortText.optional(),
    status: entityStatusSchema.optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    reason: z.string().trim().max(500).optional(),
    expectedVersion: z.number().int().min(1),
    // Stage 3.15.10: field values the client read (disjoint-field merge
    // on version mismatch). Optional — absent means strict OCC.
    base: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type UpdateEntityInput = z.infer<typeof updateEntitySchema>;
