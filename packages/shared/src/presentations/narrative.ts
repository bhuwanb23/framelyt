import { z } from "zod";
import { idSchema } from "../schemas.js";
import { presentationLayoutIdSchema, type PresentationLayoutId } from "./layouts.js";

/**
 * Stage 3.13.8: AI narrative & outline contracts.
 *
 * The narrative service asks the model for a sectioned outline
 * (per-slide intent, talking points, suggested layout, evidence
 * entity ids) grounded in bounded context assembled server-side.
 * The server then validates every cited entity id against the
 * assembled set — fabricated citations reject the whole outline
 * (see `findUnknownOutlineEvidenceIds`).
 */

export const narrativeOutlineInputSchema = z
  .object({
    goal: z.string().trim().min(10).max(2000),
    audience: z.string().trim().max(500).optional(),
    slideCount: z.number().int().min(3).max(20).optional(),
    decisionIds: z.array(idSchema).max(10).optional(),
    requirementIds: z.array(idSchema).max(10).optional(),
    roadmapIds: z.array(idSchema).max(10).optional(),
    /** 3.13.14: cross-studio sources — any product entity type except PRESENTATION/SLIDE. */
    entityIds: z.array(idSchema).max(30).optional(),
  })
  .strict();

export type NarrativeOutlineInput = z.infer<typeof narrativeOutlineInputSchema>;

export const presentationOutlineSlideSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    intent: z.string().trim().max(1000),
    talkingPoints: z.array(z.string().trim().min(1).max(500)).max(20),
    suggestedLayoutId: presentationLayoutIdSchema.nullable().optional(),
    evidenceEntityIds: z.array(idSchema).max(20),
  })
  .strict();

export type PresentationOutlineSlide = z.infer<typeof presentationOutlineSlideSchema>;

export const presentationOutlineSectionSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    slides: z.array(presentationOutlineSlideSchema).min(1).max(30),
  })
  .strict();

export type PresentationOutlineSection = z.infer<typeof presentationOutlineSectionSchema>;

export const presentationOutlineSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    goal: z.string().trim().max(2000),
    audience: z.string().trim().max(500).nullable(),
    sections: z.array(presentationOutlineSectionSchema).min(1).max(10),
    /** Entity ids the server assembled as context (grounding set). */
    sourceEntityIds: z.array(idSchema).max(30).optional(),
  })
  .strict();

export type PresentationOutline = z.infer<typeof presentationOutlineSchema>;

/** Flatten an outline's slides across sections, in order. */
export function flattenOutlineSlides(outline: PresentationOutline): PresentationOutlineSlide[] {
  return outline.sections.flatMap((section) => section.slides);
}

/**
 * Fabricated-reference guard: returns every evidence id cited by
 * the outline that is NOT in the server-assembled known set.
 * Empty result = fully grounded.
 */
export function findUnknownOutlineEvidenceIds(
  outline: PresentationOutline,
  knownEntityIds: Iterable<string>,
): string[] {
  const known = new Set(knownEntityIds);
  const unknown = new Set<string>();
  for (const slide of flattenOutlineSlides(outline)) {
    for (const id of slide.evidenceEntityIds) {
      if (!known.has(id)) unknown.add(id);
    }
  }
  return [...unknown];
}

export type { PresentationLayoutId };
