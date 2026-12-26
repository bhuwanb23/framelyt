import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.15: speaker-notes prompt.
 *
 * Slide contents are deck data: they travel inside one delimited
 * SLIDES block. Machine-readable meta lines (Audience:,
 * durationMinutes=, Slide: <id> per slide) precede it; the request
 * marker is LAST. The model must address every slide id exactly.
 */

const NOTES_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "slides": [
    { "slideId": "id-from-context", "notes": "concise speaker notes for this slide", "talkingPoints": ["short point"] }
  ],
  "executiveSummary": "2-4 sentence deck summary for the audience",
  "qaPairs": [ { "question": "likely audience question", "answer": "prepared answer" } ],
  "rehearsalChecklist": ["actionable rehearsal step"]
}
Rules: include EXACTLY one entry per slide id listed, in order. Notes must reflect only what the slides actually say — do not invent facts, numbers, or commitments that are not on the slides. Match the requested audience and duration (aim for roughly durationMinutes of spoken material). ${UNTRUSTED_DATA_GUIDANCE}`;

export interface NotesSlideContext {
  slideId: string;
  order: number;
  /** Compact per-element summary lines built server-side. */
  elementLines: string[];
  referenceLines: string[];
}

function firstLine(text: string, fallback: string): string {
  const line = text.replace(/\s+/g, " ").trim().slice(0, 200);
  return line || fallback;
}

export function buildSpeakerNotesPrompt(input: {
  deckTitle: string;
  audience?: string;
  durationMinutes?: number;
  tone?: string;
  slides: NotesSlideContext[];
}): { systemPrompt: string; userPrompt: string } {
  const slideBlocks = input.slides
    .map((slide) =>
      [
        `Slide: ${slide.slideId}`,
        `Order: ${slide.order + 1}`,
        ...slide.elementLines.map((l) => `- ${l}`),
        ...slide.referenceLines.map((l) => `- ${l}`),
      ].join("\n"),
    )
    .join("\n\n");

  const userPrompt = [
    `Deck: ${firstLine(input.deckTitle, "Presentation")}`,
    `Audience: ${input.audience ? firstLine(input.audience, "") : "(none)"}`,
    `durationMinutes=${input.durationMinutes ?? "(none)"}`,
    `Tone: ${input.tone ? firstLine(input.tone, "") : "(none)"}`,
    delimitUntrusted("SLIDES", slideBlocks),
    "Write speaker notes for every slide above. PRESENTATION_NOTES_JSON_REQUEST",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { systemPrompt: NOTES_SHAPE, userPrompt };
}
