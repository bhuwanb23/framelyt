import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  requirementDtoSchema,
  requirementLifecycleSchema,
  requirementPrioritySchema,
  requirementScopeSchema,
} from "./core.js";

// ---- 3.8.20 comments & mentions (stored; no notification delivery yet) ----

export const requirementCommentDtoSchema = z.object({
  id: idSchema,
  requirementId: idSchema,
  projectId: idSchema,
  parentId: idSchema.nullable(),
  authorId: idSchema,
  body: z.string(),
  mentions: z.array(idSchema).max(20),
  resolvedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type RequirementCommentDto = z.infer<typeof requirementCommentDtoSchema>;

export const createRequirementCommentInputSchema = z
  .object({
    body: z.string().trim().min(1).max(4000),
    parentId: idSchema.nullable().optional(),
    mentionUserIds: z.array(idSchema).max(20).optional(),
  })
  .strict();
export type CreateRequirementCommentInput = z.infer<typeof createRequirementCommentInputSchema>;

// ---- 3.8.20 saved filters ----

export const requirementSavedFilterDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  name: z.string(),
  search: z.string().nullable(),
  lifecycle: requirementLifecycleSchema.nullable(),
  scope: requirementScopeSchema.nullable(),
  createdAt: timestampSchema,
});
export type RequirementSavedFilterDto = z.infer<typeof requirementSavedFilterDtoSchema>;

export const createRequirementSavedFilterInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    search: z.string().trim().max(300).nullable().optional(),
    lifecycle: requirementLifecycleSchema.nullable().optional(),
    scope: requirementScopeSchema.nullable().optional(),
  })
  .strict();
export type CreateRequirementSavedFilterInput = z.infer<
  typeof createRequirementSavedFilterInputSchema
>;

// ---- 3.8.20 bulk lifecycle transitions ----

export const bulkTransitionInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: idSchema,
            lifecycle: requirementLifecycleSchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type BulkTransitionInput = z.infer<typeof bulkTransitionInputSchema>;

export const bulkTransitionResultSchema = z.object({
  updated: z.array(requirementDtoSchema),
  skipped: z.array(z.object({ id: idSchema, reason: z.string() })).max(100),
});
export type BulkTransitionResult = z.infer<typeof bulkTransitionResultSchema>;

// ---- 3.8.20 requirement branches (named alternative scope sets) ----

export const requirementBranchStatusSchema = z.enum(["ACTIVE", "MERGED", "ARCHIVED"]);
export type RequirementBranchStatus = z.infer<typeof requirementBranchStatusSchema>;

export const createRequirementBranchInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).optional(),
  })
  .strict();
export type CreateRequirementBranchInput = z.infer<typeof createRequirementBranchInputSchema>;

export const requirementBranchSummarySchema = z.object({
  id: idSchema,
  projectId: idSchema,
  name: z.string(),
  description: z.string(),
  status: requirementBranchStatusSchema,
  itemCount: z.number().int().min(0),
  createdBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type RequirementBranchSummary = z.infer<typeof requirementBranchSummarySchema>;

export const requirementBranchItemDtoSchema = z.object({
  id: idSchema,
  branchId: idSchema,
  requirementId: idSchema,
  reqKey: z.string(),
  title: z.string(),
  scopeOverride: requirementScopeSchema.nullable(),
  priorityOverride: requirementPrioritySchema.nullable(),
  note: z.string().nullable(),
  canonicalScope: requirementScopeSchema.nullable(),
  canonicalPriority: requirementPrioritySchema.nullable(),
  hasOverride: z.boolean(),
});
export type RequirementBranchItemDto = z.infer<typeof requirementBranchItemDtoSchema>;

export const requirementBranchDetailSchema = requirementBranchSummarySchema.extend({
  items: z.array(requirementBranchItemDtoSchema).max(2000),
});
export type RequirementBranchDetail = z.infer<typeof requirementBranchDetailSchema>;

export const addRequirementBranchItemInputSchema = z
  .object({
    requirementId: idSchema,
    scopeOverride: requirementScopeSchema.nullable().optional(),
    priorityOverride: requirementPrioritySchema.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type AddRequirementBranchItemInput = z.infer<typeof addRequirementBranchItemInputSchema>;

export const requirementBranchCompareSchema = z.object({
  branchId: idSchema,
  branchName: z.string(),
  againstBranchId: idSchema.nullable(),
  againstName: z.string(),
  onlyInBranch: z.array(z.object({ key: z.string(), title: z.string() })).max(2000),
  onlyInAgainst: z.array(z.object({ key: z.string(), title: z.string() })).max(2000),
  differing: z
    .array(
      z.object({
        key: z.string(),
        title: z.string(),
        branchScope: requirementScopeSchema.nullable(),
        branchPriority: requirementPrioritySchema.nullable(),
        againstScope: requirementScopeSchema.nullable(),
        againstPriority: requirementPrioritySchema.nullable(),
      }),
    )
    .max(2000),
});
export type RequirementBranchCompare = z.infer<typeof requirementBranchCompareSchema>;

export const mergeRequirementBranchInputSchema = z
  .object({
    itemIds: z.array(idSchema).min(1).max(500),
  })
  .strict();
export type MergeRequirementBranchInput = z.infer<typeof mergeRequirementBranchInputSchema>;

export const mergeRequirementBranchResultSchema = z.object({
  updated: z.array(requirementDtoSchema),
  skipped: z.array(z.object({ id: idSchema, reason: z.string() })).max(500),
  branch: requirementBranchSummarySchema,
});
export type MergeRequirementBranchResult = z.infer<typeof mergeRequirementBranchResultSchema>;

// ---- 3.8.20 activity timeline ----

export const requirementActivityEntrySchema = z.object({
  kind: z.enum(["REVISION", "REVIEW", "COMMENT", "AUDIT"]),
  at: timestampSchema,
  actorId: idSchema.nullable(),
  summary: z.string(),
  refId: idSchema.nullable(),
});
export type RequirementActivityEntry = z.infer<typeof requirementActivityEntrySchema>;
