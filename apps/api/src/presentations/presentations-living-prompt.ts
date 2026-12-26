import { slideElementSchema } from "@onesource/shared";
import { z } from "zod";
import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.17: Living Presentations refresh-proposals prompt.
 *
 * Stale slides travel in one delimited STALE_SLIDES block: per
 * slide the `Slide:` anchor, each stale reference with captured
 * vs current version, a digest of the live source payload, and
 * the slide's current elements as JSON (the model returns the
 * full corrected elements array per slide). The request marker
 * is LAST. Output is advisory only — the server attaches the
 * `before` snapshot itself and a human accepts each proposal.
 */

export const aiRefreshProposalSchema = z
  .object({
    slideId: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(1000),
    elements: z.array(slideElementSchema).min(1).max(200),
  })
  .strict();

export const aiRefreshOutputSchema = z
  .object({
    proposals: z.array(aiRefreshProposalSchema).max(100),
  })
  .strict();
export type AiRefreshOutput = z.infer<typeof aiRefreshOutputSchema>;

export interface RefreshPromptSlide {
  slideId: string;
  slideTitle: string;
  staleReferences: Array<{
    entityId: string;
    entityType: string;
    // null when the source captured no version (treated as current).
    capturedVersion: number | null;
    currentVersion: number;
    title: string | null;
    /** Live source payload digest (JSON text, server-capped). */
    digest: string;
  }>;
  elementsJson: string;
}

const REFRESH_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "proposals": [
    { "slideId": "slide-id", "reason": "what changed and why", "elements": [ ...full corrected slide elements... ] }
  ]
}
Rules: return one proposal per slide listed in the context, using only slide ids shown. Each proposal's elements must be the COMPLETE corrected element list for that slide: keep every element id, kind, position, and size unchanged unless the stale source forces a text change; update wording/numbers only where the live source digest contradicts the current element text. Never invent entities, metrics, or ids. ${UNTRUSTED_DATA_GUIDANCE}`;

export function buildRefreshProposalsPrompt(input: {
  deckTitle: string;
  staleSlides: RefreshPromptSlide[];
}): { systemPrompt: string; userPrompt: string } {
  const sections = input.staleSlides
    .map((slide) => {
      const refLines = slide.staleReferences
        .map(
          (ref) =>
            `Stale reference: ${ref.entityId} (${ref.entityType}) captured v${ref.capturedVersion ?? "?"} -> current v${ref.currentVersion} | ${ref.title ?? "(untitled)"}\nSource digest: ${ref.digest}`,
        )
        .join("\n");
      return [
        `Slide: ${slide.slideId} | ${slide.slideTitle.replace(/\s+/g, " ").trim().slice(0, 200) || "(untitled)"}`,
        refLines,
        `Current elements (JSON): ${slide.elementsJson}`,
      ].join("\n");
    })
    .join("\n\n");
  const userPrompt = [
    `Deck: ${input.deckTitle.replace(/\s+/g, " ").trim().slice(0, 200)}`,
    delimitUntrusted("STALE_SLIDES", sections),
    "Propose corrected elements for every stale slide. PRESENTATION_REFRESH_JSON_REQUEST",
  ].join("\n\n");
  return { systemPrompt: REFRESH_SHAPE, userPrompt };
}
