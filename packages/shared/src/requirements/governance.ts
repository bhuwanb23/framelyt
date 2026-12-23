import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  requirementDtoSchema,
  requirementLifecycleSchema,
  requirementScopeSchema,
} from "./core.js";

// Stage 3.8 Wave E contracts: review & approval + baselines (3.8.15),
// versioning & change history (3.8.16), impact analysis (3.8.17).
// Baselines and reviews are immutable records; impact previews never write.

// ---- 3.8.15 reviews ----

export const requirementReviewActionSchema = z.enum([
  "SUBMITTED",
  "APPROVED",
  "CHANGES_REQUESTED",
  "REJECTED",
  "SUPERSEDED",
]);
export type RequirementReviewAction = z.infer<typeof requirementReviewActionSchema>;

export const recordReviewInputSchema = z
  .object({
    action: requirementReviewActionSchema,
    rationale: z.string().trim().max(2000).optional(),
    reviewerId: idSchema.nullable().optional(),
  })
  .strict();
export type RecordReviewInput = z.infer<typeof recordReviewInputSchema>;

export const requirementReviewDtoSchema = z
  .object({
    id: idSchema,
    requirementId: idSchema,
    projectId: idSchema,
    action: requirementReviewActionSchema,
    rationale: z.string().nullable(),
    reviewerId: idSchema.nullable(),
    createdById: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type RequirementReviewDto = z.infer<typeof requirementReviewDtoSchema>;

export const recordReviewResultSchema = z
  .object({
    review: requirementReviewDtoSchema,
    requirement: requirementDtoSchema,
  })
  .strict();
export type RecordReviewResult = z.infer<typeof recordReviewResultSchema>;

// ---- 3.8.15 baselines ----

export const createBaselineInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    versionLabel: z.string().trim().min(1).max(60),
  })
  .strict();
export type CreateBaselineInput = z.infer<typeof createBaselineInputSchema>;

export const requirementBaselineItemDtoSchema = z
  .object({
    id: idSchema,
    requirementId: idSchema,
    reqKey: z.string(),
    entityVersion: z.number().int().min(1),
    title: z.string(),
    lifecycle: requirementLifecycleSchema,
    scope: requirementScopeSchema,
  })
  .strict();
export type RequirementBaselineItemDto = z.infer<typeof requirementBaselineItemDtoSchema>;

export const requirementBaselineSummarySchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    name: z.string(),
    versionLabel: z.string(),
    status: z.enum(["ACTIVE", "SUPERSEDED"]),
    itemCount: z.number().int().min(0),
    createdById: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type RequirementBaselineSummary = z.infer<typeof requirementBaselineSummarySchema>;

export const requirementBaselineDtoSchema = requirementBaselineSummarySchema
  .extend({ items: z.array(requirementBaselineItemDtoSchema) })
  .strict();
export type RequirementBaselineDto = z.infer<typeof requirementBaselineDtoSchema>;

export const baselineCompareSchema = z
  .object({
    baselineId: idSchema,
    baselineName: z.string(),
    added: z.array(z.object({ key: z.string(), title: z.string() }).strict()),
    removed: z.array(
      z.object({ key: z.string(), title: z.string(), baselineVersion: z.number().int() }).strict(),
    ),
    changed: z.array(
      z
        .object({
          key: z.string(),
          title: z.string(),
          baselineVersion: z.number().int(),
          currentVersion: z.number().int(),
        })
        .strict(),
    ),
    unchangedCount: z.number().int().min(0),
  })
  .strict();
export type BaselineCompare = z.infer<typeof baselineCompareSchema>;

// ---- 3.8.16 history ----

export const requirementSnapshotSchema = z
  .object({
    title: z.string(),
    entityStatus: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
    lifecycle: requirementLifecycleSchema,
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();
export type RequirementSnapshot = z.infer<typeof requirementSnapshotSchema>;

export const requirementRevisionDetailSchema = z
  .object({
    id: idSchema,
    requirementId: idSchema,
    version: z.number().int().min(1),
    changeReason: z.string().nullable(),
    createdById: idSchema,
    createdAt: timestampSchema,
    snapshot: requirementSnapshotSchema,
  })
  .strict();
export type RequirementRevisionDetail = z.infer<typeof requirementRevisionDetailSchema>;

export const requirementFieldDiffSchema = z
  .object({ field: z.string(), before: z.unknown(), after: z.unknown() })
  .strict();
export type RequirementFieldDiff = z.infer<typeof requirementFieldDiffSchema>;

export const requirementRevisionDiffSchema = z
  .object({
    requirementId: idSchema,
    fromVersion: z.number().int().min(1),
    toVersion: z.number().int().min(1),
    changes: z.array(requirementFieldDiffSchema),
  })
  .strict();
export type RequirementRevisionDiff = z.infer<typeof requirementRevisionDiffSchema>;

export const restoreRevisionInputSchema = z
  .object({ changeReason: z.string().trim().max(500).optional() })
  .strict();
export type RestoreRevisionInput = z.infer<typeof restoreRevisionInputSchema>;

// ---- 3.8.17 impact analysis ----

// Prefixed: changes.js already exports an unrelated ImpactCategory vocabulary.
export const requirementImpactCategorySchema = z.enum([
  "DIRECT_REFERENCE",
  "DEPENDENCY_IMPACT",
  "POSSIBLE_CONTRADICTION",
  "STALE",
  "REVIEW_REQUIRED",
]);
export type RequirementImpactCategory = z.infer<typeof requirementImpactCategorySchema>;

export const impactPreviewInputSchema = z
  .object({
    patch: z
      .object({
        title: z.string().trim().min(1).max(300).optional(),
        description: z.string().trim().min(1).max(4000).optional(),
        rationale: z.string().trim().max(4000).optional(),
        scope: requirementScopeSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type ImpactPreviewInput = z.infer<typeof impactPreviewInputSchema>;

export const impactAffectedItemSchema = z
  .object({
    category: requirementImpactCategorySchema,
    entityId: idSchema.nullable(),
    entityType: z.string(),
    title: z.string(),
    key: z.string().nullable(),
    relation: z.string(),
    suggestion: z.string(),
  })
  .strict();
export type ImpactAffectedItem = z.infer<typeof impactAffectedItemSchema>;

export const impactAnalysisSchema = z
  .object({
    requirementId: idSchema,
    requirementKey: z.string(),
    changes: z.array(requirementFieldDiffSchema),
    affected: z.array(impactAffectedItemSchema),
    summary: z.string(),
  })
  .strict();
export type ImpactAnalysis = z.infer<typeof impactAnalysisSchema>;
