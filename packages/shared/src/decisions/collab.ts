import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.21 (part 1) decision collaboration contracts:
 * comments with @mentions. A mention handle (`@email` or `@userId`)
 * resolves to a workspace member; resolved user ids are stored on
 * the comment and notified through the 3.10 notification infra.
 */

export const decisionCommentSchema = z
  .object({
    id: idSchema,
    decisionId: idSchema,
    authorId: idSchema,
    body: z.string().trim().min(1).max(8000),
    mentions: z.array(idSchema).max(50),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type DecisionComment = z.infer<typeof decisionCommentSchema>;

export const createDecisionCommentInputSchema = z
  .object({
    body: z.string().trim().min(1).max(8000),
  })
  .strict();
export type CreateDecisionCommentInput = z.infer<typeof createDecisionCommentInputSchema>;

export const updateDecisionCommentInputSchema = z
  .object({
    body: z.string().trim().min(1).max(8000),
  })
  .strict();
export type UpdateDecisionCommentInput = z.infer<typeof updateDecisionCommentInputSchema>;

/** Pure mention-handle extraction: `@handle` tokens (emails/user ids). */
export function extractMentionHandles(body: string): string[] {
  const found =
    body.match(
      /@([A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9][A-Za-z0-9._%+-]*)/g,
    ) ?? [];
  const handles = found.map((h) => h.slice(1)).filter((h) => h.length >= 2 && h.length <= 120);
  return [...new Set(handles)];
}
