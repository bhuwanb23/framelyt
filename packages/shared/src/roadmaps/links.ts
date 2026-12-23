import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { roadmapItemStatusSchema, nowNextLaterSchema } from "./core.js";

// Stage 3.9.6/3.9.7: item links (requirements/goals via Relationship engine),
// link targets, and per-user saved views.

export const roadmapLinkTypeSchema = z.enum(["IMPLEMENTS", "CONTRIBUTES_TO", "RELATES_TO"]);
export type RoadmapLinkType = z.infer<typeof roadmapLinkTypeSchema>;

export const createRoadmapLinkInputSchema = z
  .object({
    targetId: idSchema,
    linkType: roadmapLinkTypeSchema,
  })
  .strict();
export type CreateRoadmapLinkInput = z.infer<typeof createRoadmapLinkInputSchema>;

export const roadmapLinkDtoSchema = z
  .object({
    id: idSchema,
    sourceId: idSchema,
    targetId: idSchema,
    targetType: z.string().trim().min(1).max(40),
    targetTitle: z.string().trim().max(300),
    linkType: roadmapLinkTypeSchema,
  })
  .strict();
export type RoadmapLinkDto = z.infer<typeof roadmapLinkDtoSchema>;

export const roadmapLinkTargetSchema = z
  .object({
    id: idSchema,
    type: z.enum(["REQUIREMENT", "GOAL", "DECISION", "OPPORTUNITY"]),
    title: z.string().trim().max(300),
    key: z.string().trim().max(24).nullable(),
  })
  .strict();
export type RoadmapLinkTarget = z.infer<typeof roadmapLinkTargetSchema>;

export const roadmapViewTypeSchema = z.enum([
  "NOW_NEXT_LATER",
  "TIMELINE",
  "QUARTERLY",
  "RELEASE",
  "KANBAN",
  "GANTT",
  "DEPENDENCY_GRAPH",
  "GOAL_BASED",
]);
export type RoadmapViewType = z.infer<typeof roadmapViewTypeSchema>;

/** Shared view filters (§10: consistent filters across views). */
export const roadmapViewFiltersSchema = z
  .object({
    search: z.string().trim().max(200).optional(),
    itemType: z.string().trim().max(40).optional(),
    planningStatus: roadmapItemStatusSchema.optional(),
    nowNextLater: nowNextLaterSchema.optional(),
  })
  .strict();
export type RoadmapViewFilters = z.infer<typeof roadmapViewFiltersSchema>;

export const roadmapSavedViewDtoSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    roadmapId: idSchema.nullable(),
    userId: idSchema,
    name: z.string().trim().min(1).max(200),
    viewType: roadmapViewTypeSchema,
    filters: roadmapViewFiltersSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapSavedViewDto = z.infer<typeof roadmapSavedViewDtoSchema>;

export const createRoadmapSavedViewInputSchema = z
  .object({
    roadmapId: idSchema.nullable().optional(),
    name: z.string().trim().min(1).max(200),
    viewType: roadmapViewTypeSchema,
    filters: roadmapViewFiltersSchema.optional(),
  })
  .strict();
export type CreateRoadmapSavedViewInput = z.infer<typeof createRoadmapSavedViewInputSchema>;
