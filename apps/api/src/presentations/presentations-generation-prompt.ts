import type { PresentationOutlineSlide } from "@onesource/shared";
import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";
import type { NarrativeContextEntity } from "./presentations-narrative-prompt.js";

/**
 * Stage 3.13.9: per-slide generation prompt.
 *
 * Shape block in the system prompt; slide intent/talking points
 * and entity snippets travel in delimited untrusted blocks; meta
 * lines (Outline slide:/Title:/Layout:/Intent:) anchor providers
 * and the deterministic fake. Request marker LAST.
 */

const GENERATE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "elements": [
    { "id": "unique-id", "kind": "TEXT", "text": "words", "x": 64, "y": 48, "width": 1152, "height": 110, "fontSize": 44 }
  ],
  "speakerNotes": "presenter notes or empty string"
}
Element kinds: TEXT (needs text), SHAPE (needs shape RECT|ROUNDED|ELLIPSE and fill), IMAGE (needs src), ICON (needs icon), CHART, TABLE, DIAGRAM, ROADMAP, METRIC, PRODUCT_REFERENCE. Every element needs id, x, y, width, height. All elements MUST lie inside the 1280x720 slide: x>=0, y>=0, x+width<=1280, y+height<=720. Element ids must be unique. ${UNTRUSTED_DATA_GUIDANCE}`;

function firstLine(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 300);
}

export function buildSlideGenerationPrompt(input: {
  deckTitle: string;
  sectionTitle: string;
  slide: PresentationOutlineSlide;
  entities: NarrativeContextEntity[];
}): { systemPrompt: string; userPrompt: string } {
  const { slide } = input;
  const entityLines =
    input.entities.length > 0
      ? input.entities
          .map((e) => `- [${e.id}] (${e.type}) ${e.title} (v${e.version}, ${e.status})`)
          .join("\n")
      : "(none)";
  const snippetBlocks = input.entities
    .filter((e) => e.snippet)
    .map((e) => `Entity ${e.id} (${e.type}) ${e.title}:\n${delimitUntrusted("ENTITY", e.snippet)}`)
    .join("\n\n");

  const userPrompt = [
    `Deck: ${input.deckTitle}`,
    `Section: ${input.sectionTitle}`,
    `Outline slide: ${slide.id}`,
    `Title: ${firstLine(slide.title)}`,
    `Layout: ${slide.suggestedLayoutId ?? "(none)"}`,
    `Intent: ${firstLine(slide.intent)}`,
    delimitUntrusted("INTENT", slide.intent),
    slide.talkingPoints.length
      ? delimitUntrusted("TALKING_POINTS", slide.talkingPoints.join("\n"))
      : "",
    `Evidence entities:\n${entityLines}`,
    snippetBlocks ? `Entity snippets:\n${snippetBlocks}` : "",
    "Generate the elements for this one slide. PRESENTATION_GENERATE_JSON_REQUEST",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { systemPrompt: GENERATE_SHAPE, userPrompt };
}
