import { z } from "zod";
import { idSchema } from "../schemas.js";
import { slideElementSchema } from "./deck.js";
import { slideReferenceDtoSchema } from "./evidence.js";

/**
 * Stage 3.13.17: Living Presentations.
 *
 * A slide reference is stale when the referenced entity has moved
 * past the captured version (see evidence.ts). The stale sweep
 * reports every stale slide; the refresh-proposals endpoint asks
 * the AI for corrected elements per stale slide and returns them
 * as before/after pairs for human review — proposals are NEVER
 * applied automatically. Applying an accepted proposal rewrites
 * only that slide (version-checked), restamps its references to
 * the live versions, and leaves every other slide untouched.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);

/** One slide whose references no longer match their sources. */
export const presentationStaleSlideSchema = z
  .object({
    slideId: idSchema,
    /** Only the stale references on this slide. */
    staleReferences: z.array(slideReferenceDtoSchema).min(1).max(100),
  })
  .strict();
export type PresentationStaleSlide = z.infer<typeof presentationStaleSlideSchema>;

/** Deck-wide stale sweep result (GET /presentations/:id/stale). */
export const presentationStaleReportSchema = z
  .object({
    presentationId: idSchema,
    staleSlides: z.array(presentationStaleSlideSchema).max(500),
    staleSlideCount: z.number().int().min(0).max(500),
  })
  .strict();
export type PresentationStaleReport = z.infer<typeof presentationStaleReportSchema>;

/**
 * One proposed refresh: the slide's current elements (`before`,
 * server-attached — never trusted from the model) and the AI's
 * corrected elements (`after`), with the stale references that
 * motivated the change.
 */
export const refreshProposalSchema = z
  .object({
    slideId: idSchema,
    reason: shortText(1000),
    before: z.array(slideElementSchema).max(200),
    after: z.array(slideElementSchema).min(1).max(200),
    staleReferences: z.array(slideReferenceDtoSchema).min(1).max(100),
  })
  .strict();
export type RefreshProposal = z.infer<typeof refreshProposalSchema>;

export const refreshProposalsResultSchema = z
  .object({
    proposals: z.array(refreshProposalSchema).max(100),
  })
  .strict();
export type RefreshProposalsResult = z.infer<typeof refreshProposalsResultSchema>;

/** Body for POST /presentations/:id/refresh-proposals (no options yet). */
export const requestRefreshProposalsInputSchema = z.object({}).strict();
export type RequestRefreshProposalsInput = z.infer<typeof requestRefreshProposalsInputSchema>;

/** One accepted slide in an apply-refresh request. */
export const acceptedRefreshSlideSchema = z
  .object({
    slideId: idSchema,
    /** The proposal's `after` elements, re-validated server-side. */
    elements: z.array(slideElementSchema).min(1).max(200),
    /**
     * The proposal's `before` elements. The apply fails with 409
     * when the slide changed since the proposal was generated, so
     * a refresh can never silently overwrite newer edits.
     */
    before: z.array(slideElementSchema).max(200),
  })
  .strict();
export type AcceptedRefreshSlide = z.infer<typeof acceptedRefreshSlideSchema>;

export const applyRefreshInputSchema = z
  .object({
    accepted: z.array(acceptedRefreshSlideSchema).min(1).max(100),
  })
  .strict();
export type ApplyRefreshInput = z.infer<typeof applyRefreshInputSchema>;

/** Result of POST /presentations/:id/apply-refresh. */
export const applyRefreshResultSchema = z
  .object({
    appliedSlideIds: z.array(idSchema).max(100),
    /** Deck version after the bump. */
    deckVersion: z.number().int().min(1),
  })
  .strict();
export type ApplyRefreshResult = z.infer<typeof applyRefreshResultSchema>;
