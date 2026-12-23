import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { roadmapItemStatusSchema, roadmapItemTypeSchema } from "./core.js";
import { isoDateStringSchema } from "./scheduling.js";

/**
 * Stage 3.9.17 living roadmaps: requirement-change impact analysis.
 * Reports are computed-only (linked items, affected milestones,
 * stale links, schedule delta, deterministic suggestions) — applying
 * a suggestion is a separate, explicit step (approval flow 3.9.18).
 */

export const roadmapImpactPreviewInputSchema = z
  .object({
    requirementIds: z.array(idSchema).min(1).max(50),
  })
  .strict();
export type RoadmapImpactPreviewInput = z.infer<typeof roadmapImpactPreviewInputSchema>;

export const roadmapImpactRequirementSchema = z
  .object({
    id: idSchema,
    title: z.string(),
    lifecycleStatus: z.string().nullable(),
  })
  .strict();
export type RoadmapImpactRequirement = z.infer<typeof roadmapImpactRequirementSchema>;

export const roadmapImpactAffectedItemSchema = z
  .object({
    itemId: idSchema,
    title: z.string(),
    itemType: roadmapItemTypeSchema,
    planningStatus: roadmapItemStatusSchema,
    reason: z.enum(["linked"]),
  })
  .strict();
export type RoadmapImpactAffectedItem = z.infer<typeof roadmapImpactAffectedItemSchema>;

export const roadmapImpactMilestoneSchema = z
  .object({
    itemId: idSchema,
    title: z.string(),
    reason: z.enum(["ancestor", "downstream"]),
  })
  .strict();
export type RoadmapImpactMilestone = z.infer<typeof roadmapImpactMilestoneSchema>;

export const roadmapImpactStaleLinkSchema = z
  .object({
    itemId: idSchema,
    requirementId: idSchema,
    linkedAt: timestampSchema,
    requirementUpdatedAt: timestampSchema,
  })
  .strict();
export type RoadmapImpactStaleLink = z.infer<typeof roadmapImpactStaleLinkSchema>;

export const roadmapImpactRoadmapSchema = z
  .object({
    roadmapId: idSchema,
    affectedItems: z.array(roadmapImpactAffectedItemSchema),
    affectedMilestones: z.array(roadmapImpactMilestoneSchema),
    staleLinks: z.array(roadmapImpactStaleLinkSchema),
    finishDate: isoDateStringSchema.nullable(),
    /** What-if finish when the linked items are excluded from the schedule. */
    finishWithoutLinkedItems: isoDateStringSchema.nullable(),
    /**
     * Working days the linked items add to the finish
     * (finishWithoutLinkedItems → finishDate; positive = scope adds time).
     */
    finishShiftWorkingDays: z.number().int().nullable(),
  })
  .strict();
export type RoadmapImpactRoadmap = z.infer<typeof roadmapImpactRoadmapSchema>;

export const roadmapImpactSuggestionTypeSchema = z.enum([
  "REVIEW_SCOPE",
  "REQUIREMENT_NOT_APPROVED",
  "STALE_LINK",
  "VERIFY_COMPLETED",
  "ESTIMATE_MISSING",
]);
export type RoadmapImpactSuggestionType = z.infer<typeof roadmapImpactSuggestionTypeSchema>;

export const roadmapImpactSuggestionSchema = z
  .object({
    type: roadmapImpactSuggestionTypeSchema,
    itemId: idSchema.nullable(),
    requirementId: idSchema.nullable(),
    message: z.string(),
  })
  .strict();
export type RoadmapImpactSuggestion = z.infer<typeof roadmapImpactSuggestionSchema>;

export const roadmapImpactReportSchema = z
  .object({
    requirementIds: z.array(idSchema),
    requirements: z.array(roadmapImpactRequirementSchema),
    roadmaps: z.array(roadmapImpactRoadmapSchema),
    suggestions: z.array(roadmapImpactSuggestionSchema),
  })
  .strict();
export type RoadmapImpactReport = z.infer<typeof roadmapImpactReportSchema>;
