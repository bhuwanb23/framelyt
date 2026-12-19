import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * 3.6.16 collaboration contracts: threaded comments anchored to an
 * element (or the canvas as a whole), mentions, and resolve state —
 * the same shape as DocumentComment (3.4.16), keyed to canvas
 * elements. Async-only by design (blueprint §20 defers real-time).
 */

export const createCanvasCommentRequestSchema = z
  .object({
    elementId: idSchema.nullable().optional(),
    body: z.string().trim().min(1).max(5000),
    mentions: z.array(idSchema).max(20).optional(),
  })
  .strict();
export type CreateCanvasCommentRequestInput = z.infer<typeof createCanvasCommentRequestSchema>;

export const replyCanvasCommentRequestSchema = z
  .object({
    body: z.string().trim().min(1).max(5000),
    mentions: z.array(idSchema).max(20).optional(),
  })
  .strict();
export type ReplyCanvasCommentRequestInput = z.infer<typeof replyCanvasCommentRequestSchema>;

export const resolveCanvasCommentRequestSchema = z
  .object({
    resolved: z.boolean(),
  })
  .strict();
export type ResolveCanvasCommentRequestInput = z.infer<typeof resolveCanvasCommentRequestSchema>;

export interface CanvasCommentDto {
  id: string;
  canvasId: string;
  elementId: string | null;
  elementLabel: string | null;
  parentId: string | null;
  authorId: string;
  authorName: string;
  body: string;
  mentions: string[];
  resolvedAt: string | null;
  createdAt: string;
  replies?: CanvasCommentDto[];
}

export const canvasCommentDtoSchema: z.ZodType<CanvasCommentDto> = z.lazy(() =>
  z.object({
    id: idSchema,
    canvasId: idSchema,
    elementId: idSchema.nullable(),
    elementLabel: z.string().max(500).nullable(),
    parentId: idSchema.nullable(),
    authorId: idSchema,
    authorName: z.string().max(300),
    body: z.string().max(5000),
    mentions: z.array(idSchema).max(20),
    resolvedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    replies: z.array(canvasCommentDtoSchema).max(200).optional(),
  }),
);

export const canvasActivityEntrySchema = z.object({
  id: idSchema,
  action: z.string().min(1).max(200),
  actorId: idSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: timestampSchema,
});
export type CanvasActivityEntry = z.infer<typeof canvasActivityEntrySchema>;
