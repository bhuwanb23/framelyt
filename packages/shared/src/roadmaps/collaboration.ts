import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { estimateUnitSchema, nowNextLaterSchema, roadmapItemStatusSchema } from "./core.js";

/**
 * Stage 3.9.20 collaboration contracts: threaded comments with
 * stored-only mentions (no notification delivery in v1), bulk item
 * updates with per-item outcomes, unified activity, and branches.
 */

export const createRoadmapCommentInputSchema = z
  .object({
    itemId: idSchema.nullable().optional(),
    parentId: idSchema.nullable().optional(),
    body: z.string().trim().min(1).max(4000),
    /** Explicit mention user ids; @tokens in the body are merged server-side. */
    mentionUserIds: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
  })
  .strict();
export type CreateRoadmapCommentInput = z.infer<typeof createRoadmapCommentInputSchema>;

export interface RoadmapCommentDto {
  id: string;
  roadmapId: string;
  itemId: string | null;
  parentId: string | null;
  authorId: string;
  body: string;
  mentions: string[];
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Replies (one level deep); empty for reply comments themselves. */
  replies: RoadmapCommentDto[];
}

export const roadmapCommentDtoSchema: z.ZodType<RoadmapCommentDto> = z
  .object({
    id: idSchema,
    roadmapId: idSchema,
    itemId: idSchema.nullable(),
    parentId: idSchema.nullable(),
    authorId: idSchema,
    body: z.string(),
    mentions: z.array(z.string()),
    resolvedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    replies: z.array(z.lazy(() => roadmapCommentDtoSchema)).max(200),
  })
  .strict();

export const roadmapBulkUpdateFieldsSchema = z
  .object({
    planningStatus: roadmapItemStatusSchema.optional(),
    priority: z.number().min(0).max(10000).nullable().optional(),
    ownerId: idSchema.nullable().optional(),
    nowNextLater: nowNextLaterSchema.nullable().optional(),
    estimateValue: z.number().min(0).max(100000).nullable().optional(),
    estimateUnit: estimateUnitSchema.nullable().optional(),
  })
  .strict();
export type RoadmapBulkUpdateFields = z.infer<typeof roadmapBulkUpdateFieldsSchema>;

export const roadmapBulkUpdateInputSchema = z
  .object({
    updates: z
      .array(
        z
          .object({
            itemId: idSchema,
            expectedVersion: z.number().int().min(1),
            fields: roadmapBulkUpdateFieldsSchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type RoadmapBulkUpdateInput = z.infer<typeof roadmapBulkUpdateInputSchema>;

export const roadmapBulkUpdateResultSchema = z
  .object({
    updated: z.array(z.object({ itemId: idSchema, version: z.number() }).strict()),
    skipped: z.array(z.object({ itemId: idSchema, reason: z.string() }).strict()),
  })
  .strict();
export type RoadmapBulkUpdateResult = z.infer<typeof roadmapBulkUpdateResultSchema>;

export const roadmapActivityKindSchema = z.enum(["revision", "audit", "comment", "approval"]);
export type RoadmapActivityKind = z.infer<typeof roadmapActivityKindSchema>;

export const roadmapActivityEntrySchema = z
  .object({
    kind: roadmapActivityKindSchema,
    at: timestampSchema,
    actorId: idSchema.nullable(),
    summary: z.string(),
    refId: idSchema,
  })
  .strict();
export type RoadmapActivityEntry = z.infer<typeof roadmapActivityEntrySchema>;

export const createRoadmapBranchInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
  })
  .strict();
export type CreateRoadmapBranchInput = z.infer<typeof createRoadmapBranchInputSchema>;
