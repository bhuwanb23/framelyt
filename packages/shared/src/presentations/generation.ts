import { z } from "zod";
import { idSchema } from "../schemas.js";
import { findOutOfBoundsElementIds, type SlideElement } from "./deck.js";
import type { SlideReference } from "./core.js";
import { presentationOutlineSchema } from "./narrative.js";

/**
 * Stage 3.13.9: AI slide generation contracts + pure validators.
 *
 * Generation turns outline entries into validated slides. The
 * server stamps slide references from the outline's evidence ids
 * (captured versions at generation time) and rejects generated
 * element sets that are out of bounds or carry duplicate ids.
 */

export const generateSlidesInputSchema = z
  .object({
    outline: presentationOutlineSchema,
    /** Generate only this section's slides. */
    sectionId: idSchema.optional(),
    /** Generate only these outline slide ids (within the section if both given). */
    slideIds: z.array(idSchema).max(30).optional(),
    /**
     * Idempotency key: a retry with the same key + scope returns
     * the already-generated slides without re-running the model.
     */
    generationKey: z.string().trim().min(1).max(200).optional(),
  })
  .strict()
  .refine((input) => !(input.sectionId && input.slideIds && input.slideIds.length === 0), {
    message: "slideIds must not be empty when provided",
  });

export type GenerateSlidesInput = z.infer<typeof generateSlidesInputSchema>;

export const presentationGenerationSlideResultSchema = z
  .object({
    outlineSlideId: idSchema,
    slideId: idSchema,
    status: z.enum(["created", "replaced", "existing"]),
  })
  .strict();

export type PresentationGenerationSlideResult = z.infer<
  typeof presentationGenerationSlideResultSchema
>;

export const presentationGenerationResultSchema = z
  .object({
    deckId: idSchema,
    deckVersion: z.number().int().min(1),
    generationKey: z.string().trim().min(1).max(200).nullable(),
    slides: z.array(presentationGenerationSlideResultSchema).max(30),
  })
  .strict();

export type PresentationGenerationResult = z.infer<typeof presentationGenerationResultSchema>;

export interface GeneratedSlideValidation {
  ok: boolean;
  outOfBoundsIds: string[];
  duplicateIds: string[];
}

/**
 * Validate a model-produced element set before placement:
 * every element inside the 1280x720 canvas, ids unique.
 */
export function validateGeneratedSlideElements(elements: SlideElement[]): GeneratedSlideValidation {
  const seen = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const el of elements) {
    if (seen.has(el.id)) duplicateIds.add(el.id);
    seen.add(el.id);
  }
  const outOfBoundsIds = findOutOfBoundsElementIds(elements);
  return {
    ok: outOfBoundsIds.length === 0 && duplicateIds.size === 0,
    outOfBoundsIds,
    duplicateIds: [...duplicateIds],
  };
}

export interface ReferenceableEntity {
  id: string;
  type: string;
  version: number;
}

/**
 * Stamp slide references from outline evidence ids: known ids
 * become references carrying the entity's current version;
 * unknown ids are reported (fabricated citations).
 */
export function stampSlideReferences(
  evidenceEntityIds: string[],
  entitiesById: ReadonlyMap<string, ReferenceableEntity>,
): { references: SlideReference[]; unknownIds: string[] } {
  const references: SlideReference[] = [];
  const unknownIds: string[] = [];
  for (const id of evidenceEntityIds) {
    const entity = entitiesById.get(id);
    if (!entity) {
      unknownIds.push(id);
      continue;
    }
    references.push({
      entityId: entity.id,
      entityType: entity.type,
      capturedVersion: entity.version,
    } as SlideReference);
  }
  return { references, unknownIds };
}
