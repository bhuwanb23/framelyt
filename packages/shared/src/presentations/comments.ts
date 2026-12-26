import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.13.19: review comments & collaboration (review-workflow
 * scope — no realtime co-editing).
 *
 * Comments anchor to a deck, optionally a slide, optionally an
 * element on that slide, and thread one level deep via parentId.
 * Mentions are `@handle` tokens in the body resolved server-side
 * against workspace membership (same rule as Decisions comments);
 * only resolved member userIds are stored. Resolve state is a
 * soft close (resolvedAt/resolvedById) for review workflows;
 * review itself rides the deck lifecycle (`submit` → IN_REVIEW).
 */

const bodySchema = z.string().trim().min(1).max(8000);

export const presentationCommentSchema = z
  .object({
    id: idSchema,
    presentationId: idSchema,
    slideId: idSchema.nullable(),
    elementId: z.string().trim().min(1).max(200).nullable(),
    authorId: idSchema,
    body: bodySchema,
    /** Resolved member user ids mentioned via @handles (author excluded). */
    mentions: z.array(idSchema).max(50),
    parentId: idSchema.nullable(),
    resolvedAt: timestampSchema.nullable(),
    resolvedById: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type PresentationComment = z.infer<typeof presentationCommentSchema>;

export const createPresentationCommentInputSchema = z
  .object({
    body: bodySchema,
    slideId: idSchema.nullable().optional(),
    elementId: z.string().trim().min(1).max(200).nullable().optional(),
    parentId: idSchema.nullable().optional(),
  })
  .strict();
export type CreatePresentationCommentInput = z.infer<typeof createPresentationCommentInputSchema>;

export const updatePresentationCommentInputSchema = z.object({ body: bodySchema }).strict();
export type UpdatePresentationCommentInput = z.infer<typeof updatePresentationCommentInputSchema>;

export const resolvePresentationCommentInputSchema = z.object({ resolved: z.boolean() }).strict();
export type ResolvePresentationCommentInput = z.infer<typeof resolvePresentationCommentInputSchema>;

/** One audit-trail entry rendered in the activity history. */
export const presentationActivityEntrySchema = z
  .object({
    id: idSchema,
    action: z.string().trim().min(1).max(200),
    actorId: idSchema.nullable(),
    createdAt: timestampSchema,
    metadata: z.string().max(4000).nullable(),
  })
  .strict();
export type PresentationActivityEntry = z.infer<typeof presentationActivityEntrySchema>;
