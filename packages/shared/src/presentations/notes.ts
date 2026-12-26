import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * Stage 3.13.15: speaker notes & communication intelligence.
 *
 * Notes are generated per slide from the slide's actual elements
 * and references, then persisted into each slide's `speakerNotes`
 * plus a deck-level pack (executive summary, Q&A prep, rehearsal
 * checklist) stored on the deck payload. Timing estimates are a
 * pure words-per-minute model so the studio can show per-slide and
 * total durations against a target.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const speakerNotesInputSchema = z
  .object({
    audience: shortText(200).optional(),
    durationMinutes: z.number().int().min(1).max(180).optional(),
    tone: shortText(100).optional(),
  })
  .strict();
export type SpeakerNotesInput = z.infer<typeof speakerNotesInputSchema>;

export const slideNotesEntrySchema = z
  .object({
    slideId: idSchema,
    notes: z.string().trim().min(1).max(10000),
    talkingPoints: z.array(shortText(500)).max(10).default([]),
  })
  .strict();
export type SlideNotesEntry = z.infer<typeof slideNotesEntrySchema>;

export const qaPairSchema = z
  .object({
    question: shortText(500),
    answer: z.string().trim().min(1).max(3000),
  })
  .strict();
export type QaPair = z.infer<typeof qaPairSchema>;

/** Deck-level communication pack persisted on the deck payload. */
export const speakerNotesPackSchema = z
  .object({
    executiveSummary: z.string().trim().max(5000),
    qaPairs: z.array(qaPairSchema).max(20),
    rehearsalChecklist: z.array(shortText(300)).max(30),
  })
  .strict();
export type SpeakerNotesPack = z.infer<typeof speakerNotesPackSchema>;

/** What the model returns (validated server-side against the deck). */
export const speakerNotesOutputSchema = z
  .object({
    slides: z.array(slideNotesEntrySchema).min(1).max(500),
    executiveSummary: z.string().trim().min(1).max(5000),
    qaPairs: z.array(qaPairSchema).max(20),
    rehearsalChecklist: z.array(shortText(300)).max(30),
  })
  .strict();
export type SpeakerNotesOutput = z.infer<typeof speakerNotesOutputSchema>;

export const slideNotesTimingSchema = z
  .object({
    slideId: idSchema,
    seconds: z.number().int().min(0),
  })
  .strict();
export type SlideNotesTiming = z.infer<typeof slideNotesTimingSchema>;

export const speakerNotesResultSchema = z
  .object({
    deckId: idSchema,
    deckVersion: z.number().int().min(1),
    slides: z.array(slideNotesTimingSchema).max(500),
    totalSeconds: z.number().int().min(0),
    targetSeconds: z.number().int().min(0).nullable(),
    executiveSummary: z.string().trim().max(5000),
    qaPairs: z.array(qaPairSchema).max(20),
    rehearsalChecklist: z.array(shortText(300)).max(30),
  })
  .strict();
export type SpeakerNotesResult = z.infer<typeof speakerNotesResultSchema>;

// ---------------------------------------------------------------------------
// Timing model + slide-id grounding (pure)

const WORDS_PER_SECOND = 2.5; // ~150 wpm conversational pace

export function estimateTextSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.ceil(words / WORDS_PER_SECOND);
}

/** Seconds for one slide's notes + talking points (0 for empty notes). */
export function estimateSlideNotesSeconds(entry: {
  notes: string;
  talkingPoints: string[];
}): number {
  return estimateTextSeconds([entry.notes, ...entry.talkingPoints].join(" "));
}

/** Ids present in notes but not on the deck (fabricated/misaddressed). */
export function findUnknownNotesSlideIds(
  output: SpeakerNotesOutput,
  knownSlideIds: string[],
): string[] {
  const known = new Set(knownSlideIds);
  return [...new Set(output.slides.map((s) => s.slideId).filter((id) => !known.has(id)))];
}

/** Deck slides the model failed to address. */
export function findMissingNotesSlideIds(
  output: SpeakerNotesOutput,
  knownSlideIds: string[],
): string[] {
  const addressed = new Set(output.slides.map((s) => s.slideId));
  return knownSlideIds.filter((id) => !addressed.has(id));
}
