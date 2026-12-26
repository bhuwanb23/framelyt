import { z } from "zod";
import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.16: AI quality critique prompt.
 *
 * Advisory narrative/audience judgement layered over the
 * deterministic engine. Slide texts travel in one delimited
 * CONTENT block; `Slide:` meta lines anchor ids; the request
 * marker is LAST. Findings are validated and merged server-side —
 * the model never writes deck content.
 */

export const aiQualityFindingSchema = z
  .object({
    slideId: z.string().trim().min(1).max(200).nullable(),
    severity: z.enum(["error", "warning", "info"]),
    category: z.enum(["CONTENT", "VISUAL", "COMMUNICATION"]),
    message: z.string().trim().min(1).max(1000),
    suggestion: z.string().trim().min(1).max(1000),
  })
  .strict();

export const aiQualityOutputSchema = z
  .object({
    findings: z.array(aiQualityFindingSchema).max(100),
  })
  .strict();
export type AiQualityOutput = z.infer<typeof aiQualityOutputSchema>;

const QUALITY_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "findings": [
    { "slideId": "id-or-null", "severity": "warning", "category": "COMMUNICATION", "message": "what is wrong", "suggestion": "how to fix it" }
  ]
}
Rules: judge narrative coherence, audience fit, logical slide order, and clarity of takeaway. Reference only slide ids listed in the context (or null for deck-level findings). Be specific and actionable; do not repeat purely mechanical issues (overflow, overlap) unless they harm the message. ${UNTRUSTED_DATA_GUIDANCE}`;

export function buildQualityReviewPrompt(input: {
  deckTitle: string;
  audience?: string;
  slides: Array<{ slideId: string; order: number; text: string }>;
}): { systemPrompt: string; userPrompt: string } {
  const slideLines = input.slides
    .map((s) => `Slide: ${s.slideId} | ${s.order + 1}. ${s.text.slice(0, 600)}`)
    .join("\n");
  const userPrompt = [
    `Deck: ${input.deckTitle.replace(/\s+/g, " ").trim().slice(0, 200)}`,
    `Audience: ${input.audience ? input.audience.replace(/\s+/g, " ").trim().slice(0, 200) : "(none)"}`,
    delimitUntrusted("CONTENT", slideLines),
    "Review this deck's narrative quality. PRESENTATION_QUALITY_JSON_REQUEST",
  ].join("\n\n");
  return { systemPrompt: QUALITY_SHAPE, userPrompt };
}
