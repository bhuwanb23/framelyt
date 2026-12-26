import type { SlideElement, SlideReference } from "@onesource/shared";
import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.10: AI slide editing prompt.
 *
 * The model returns typed operations only — the shape block in
 * the system prompt forbids raw payload replacement. The user
 * instruction travels in a delimited untrusted block; element
 * and reference lists use the `- [id] (KIND) "text"` anchoring
 * format. Request marker LAST.
 */

const EDIT_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "operations": [
    { "type": "set-text", "elementId": "existing-id", "text": "new text" },
    { "type": "add-element", "element": { "id": "new-id", "kind": "TEXT", "text": "words", "x": 64, "y": 190, "width": 600, "height": 90 } },
    { "type": "remove-element", "elementId": "existing-id" },
    { "type": "move-element", "elementId": "existing-id", "x": 100, "y": 120 },
    { "type": "set-layout", "layoutId": "TWO_COLUMN" },
    { "type": "set-theme", "themeId": "DARK" }
  ],
  "summary": "one-sentence summary of the edit"
}
Rules: operations reference only element ids listed below. add-element ids must be new. set-text only works on TEXT elements. set-layout layoutId must be one of TITLE, TITLE_CONTENT, TWO_COLUMN, AGENDA, METRICS, ROADMAP, QUOTE, CLOSING. set-theme themeId must be one of DEFAULT, EXECUTIVE, MINIMAL, DARK. Every element must lie inside the 1280x720 slide. ${UNTRUSTED_DATA_GUIDANCE}`;

function elementLine(element: SlideElement): string {
  const text = element.kind === "TEXT" ? element.text.replace(/\s+/g, " ").slice(0, 80) : "";
  const label = element.kind === "TEXT" ? ` "${text}"` : "";
  return `- [${element.id}] (${element.kind})${label}`;
}

export function buildSlideEditPrompt(input: {
  deckTitle: string;
  slideId: string;
  instruction: string;
  scopeElementIds?: string[];
  layoutId: string | null;
  elements: SlideElement[];
  references: SlideReference[];
}): { systemPrompt: string; userPrompt: string } {
  const firstLine = input.instruction.replace(/\s+/g, " ").trim().slice(0, 300);
  const userPrompt = [
    `Deck: ${input.deckTitle}`,
    `Slide: ${input.slideId}`,
    `Layout: ${input.layoutId ?? "(freeform)"}`,
    `Instruction: ${firstLine}`,
    delimitUntrusted("INSTRUCTION", input.instruction),
    `Scope element ids: ${
      input.scopeElementIds?.length ? input.scopeElementIds.join(", ") : "(whole slide)"
    }`,
    `Elements:\n${input.elements.map(elementLine).join("\n") || "(none)"}`,
    input.references.length
      ? `References:\n${input.references
          .map(
            (r) => `- Reference: [${r.entityId}] (${r.entityType}) captured v${r.capturedVersion}`,
          )
          .join("\n")}`
      : "",
    "Edit this slide with typed operations. PRESENTATION_EDIT_JSON_REQUEST",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { systemPrompt: EDIT_SHAPE, userPrompt };
}
