import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import {
  roadmapItemTypeSchema,
  roadmapLifecycleStatusSchema,
  type RoadmapLifecycleStatus,
} from "./core.js";

/**
 * Stage 3.9.18 roadmap versioning & approval contracts. Lifecycle is
 * payload-carried (`lifecycleStatus` on the roadmap payload; legacy
 * rows without it read as ACTIVE via the mapper). Baselines are
 * immutable named snapshots — there is intentionally no update route.
 */

/** Allowed forward transitions (enforced server-side; invalid → 400). */
export const ROADMAP_LIFECYCLE_TRANSITIONS: Record<
  RoadmapLifecycleStatus,
  RoadmapLifecycleStatus[]
> = {
  DRAFT: ["IN_REVIEW", "ARCHIVED"],
  IN_REVIEW: ["APPROVED", "DRAFT", "ARCHIVED"],
  APPROVED: ["ACTIVE", "ARCHIVED"],
  ACTIVE: ["SUPERSEDED", "ARCHIVED"],
  SUPERSEDED: ["ARCHIVED"],
  ARCHIVED: [],
};

export const roadmapLifecycleTransitionInputSchema = z
  .object({
    action: roadmapLifecycleStatusSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type RoadmapLifecycleTransitionInput = z.infer<typeof roadmapLifecycleTransitionInputSchema>;

export const createRoadmapBaselineInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
  })
  .strict();
export type CreateRoadmapBaselineInput = z.infer<typeof createRoadmapBaselineInputSchema>;

export const roadmapBaselineStatusSchema = z.enum(["ACTIVE", "SUPERSEDED"]);
export type RoadmapBaselineStatus = z.infer<typeof roadmapBaselineStatusSchema>;

export const roadmapBaselineDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    name: z.string(),
    status: roadmapBaselineStatusSchema,
    itemCount: z.number().int().min(0),
    createdById: idSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapBaselineDto = z.infer<typeof roadmapBaselineDtoSchema>;

export const roadmapBaselineFieldChangeSchema = z
  .object({
    from: z.unknown(),
    to: z.unknown(),
  })
  .strict();

export const roadmapBaselineDiffSchema = z
  .object({
    baselineId: idSchema,
    roadmapId: idSchema,
    added: z.array(
      z.object({ itemId: idSchema, title: z.string(), itemType: roadmapItemTypeSchema }).strict(),
    ),
    removed: z.array(
      z.object({ itemId: idSchema, title: z.string(), itemType: roadmapItemTypeSchema }).strict(),
    ),
    changed: z.array(
      z
        .object({
          itemId: idSchema,
          title: z.string(),
          fields: z.record(roadmapBaselineFieldChangeSchema),
        })
        .strict(),
    ),
    dependenciesAdded: z.number().int().min(0),
    dependenciesRemoved: z.number().int().min(0),
  })
  .strict();
export type RoadmapBaselineDiff = z.infer<typeof roadmapBaselineDiffSchema>;

export const roadmapRestoreOutputSchema = z
  .object({
    baselineId: idSchema,
    roadmapId: idSchema,
    updatedItems: z.number().int().min(0),
    createdItems: z.number().int().min(0),
    cancelledItems: z.number().int().min(0),
    restoredDependencies: z.number().int().min(0),
    restoredLinks: z.number().int().min(0),
  })
  .strict();
export type RoadmapRestoreOutput = z.infer<typeof roadmapRestoreOutputSchema>;

export const createRoadmapApprovalRequestInputSchema = z
  .object({
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type CreateRoadmapApprovalRequestInput = z.infer<
  typeof createRoadmapApprovalRequestInputSchema
>;

export const roadmapApprovalDecisionSchema = z.enum(["APPROVED", "REJECTED"]);
export type RoadmapApprovalDecision = z.infer<typeof roadmapApprovalDecisionSchema>;

export const decideRoadmapApprovalRequestInputSchema = z
  .object({
    decision: roadmapApprovalDecisionSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DecideRoadmapApprovalRequestInput = z.infer<
  typeof decideRoadmapApprovalRequestInputSchema
>;

export const roadmapApprovalRequestStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED"]);
export type RoadmapApprovalRequestStatus = z.infer<typeof roadmapApprovalRequestStatusSchema>;

export const roadmapApprovalRequestDtoSchema = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    status: roadmapApprovalRequestStatusSchema,
    note: z.string().nullable(),
    requestedById: idSchema,
    decidedById: idSchema.nullable(),
    decisionNote: z.string().nullable(),
    decidedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type RoadmapApprovalRequestDto = z.infer<typeof roadmapApprovalRequestDtoSchema>;
