import { z } from "zod";
import { idSchema } from "../schemas.js";
import { slideReferenceSchema } from "./core.js";

/**
 * Stage 3.13.12: Product Brain evidence integration.
 *
 * Slide references are stamped at attach/generation time with the
 * source entity's version. The evidence read-model resolves each
 * reference against the live entity so the studio can show titles
 * and a freshness badge (stale = captured version no longer matches
 * the live version). Detection is display-only here; automatic
 * rewrite is deferred to 3.13.17. Attach is grounded: the entity
 * must exist in the same project (fabricated ids are rejected).
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);

/** A slide reference resolved against its live source entity. */
export const slideReferenceDtoSchema = slideReferenceSchema
  .extend({
    /** Live entity title, or null when the source no longer resolves. */
    title: z.string().trim().max(500).nullable(),
    /** Live source version, or null when unresolvable. */
    currentVersion: z.number().int().min(0).nullable(),
    /** True when capturedVersion differs from the live version. */
    stale: z.boolean(),
  })
  .strict();
export type SlideReferenceDto = z.infer<typeof slideReferenceDtoSchema>;

export const slideReferencesResponseSchema = z
  .object({
    references: z.array(slideReferenceDtoSchema).max(100),
  })
  .strict();
export type SlideReferencesResponse = z.infer<typeof slideReferencesResponseSchema>;

/** One source entity cited by at least one slide in the deck. */
export const deckSourceIndexEntrySchema = z
  .object({
    entityId: idSchema,
    entityType: shortText(64),
    title: z.string().trim().max(500).nullable(),
    currentVersion: z.number().int().min(0).nullable(),
    /** True when any citing slide captured an older version. */
    stale: z.boolean(),
    slideIds: z.array(idSchema).max(500),
  })
  .strict();
export type DeckSourceIndexEntry = z.infer<typeof deckSourceIndexEntrySchema>;

export const deckSourceIndexResponseSchema = z
  .object({
    sources: z.array(deckSourceIndexEntrySchema).max(500),
  })
  .strict();
export type DeckSourceIndexResponse = z.infer<typeof deckSourceIndexResponseSchema>;

/** expectedVersion is the SLIDE version (reference change is slide content). */
export const addSlideReferenceInputSchema = z
  .object({
    entityId: idSchema,
    /** When supplied, must match the entity's actual type. */
    entityType: shortText(64).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type AddSlideReferenceInput = z.infer<typeof addSlideReferenceInputSchema>;

export const removeSlideReferenceInputSchema = z
  .object({
    entityId: idSchema,
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type RemoveSlideReferenceInput = z.infer<typeof removeSlideReferenceInputSchema>;

/** Freshness rule: a reference is stale when versions no longer match. */
export function isSlideReferenceStale(
  capturedVersion: number | null | undefined,
  currentVersion: number | null | undefined,
): boolean {
  if (currentVersion === null || currentVersion === undefined) return false;
  return capturedVersion !== currentVersion;
}
