import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.8: narrative outline prompt.
 *
 * Goal/audience/entity snippets are user- or entity-supplied text,
 * so they travel inside <<<LABEL … LABEL>>> delimited blocks
 * declared untrusted (3.11.23 pattern). Machine-readable meta
 * lines (Goal:/Audience:/slideCount=) precede the delimited goal
 * so providers and tests can anchor on them. The JSON shape block
 * lives in the system prompt; the request marker is LAST.
 */

export interface NarrativeContextEntity {
  id: string;
  type: string;
  title: string;
  version: number;
  status: string;
  snippet: string;
}

const OUTLINE_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
{
  "title": "deck title",
  "goal": "restated goal",
  "audience": "audience or null",
  "sections": [
    {
      "id": "section-1",
      "title": "section heading",
      "slides": [
        {
          "id": "slide-1",
          "title": "slide title",
          "intent": "what this slide must convey and why",
          "talkingPoints": ["speaker talking point"],
          "suggestedLayoutId": "TITLE_CONTENT",
          "evidenceEntityIds": []
        }
      ]
    }
  ]
}
Rules: produce approximately the requested number of slides across 1-3 sections. suggestedLayoutId must be one of TITLE, TITLE_CONTENT, TWO_COLUMN, AGENDA, METRICS, ROADMAP, QUOTE, CLOSING, or null. evidenceEntityIds may ONLY contain ids from the entity list provided; use [] when a slide has no grounded evidence. ${UNTRUSTED_DATA_GUIDANCE}`;

function firstLine(text: string, fallback: string): string {
  const line = text.replace(/\s+/g, " ").trim().slice(0, 200);
  return line || fallback;
}

export function buildNarrativeOutlinePrompt(input: {
  deckTitle: string;
  goal: string;
  audience?: string;
  slideCount: number;
  entities: NarrativeContextEntity[];
}): { systemPrompt: string; userPrompt: string } {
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
    `Goal: ${firstLine(input.goal, "Presentation")}`,
    `Audience: ${input.audience ? firstLine(input.audience, "") : "(none)"}`,
    `slideCount=${input.slideCount}`,
    delimitUntrusted("GOAL", input.goal),
    `Source entities (the only ids allowed in evidenceEntityIds):\n${entityLines}`,
    snippetBlocks ? `Entity snippets:\n${snippetBlocks}` : "",
    "Outline this presentation from the goal and grounded entities above. PRESENTATION_OUTLINE_JSON_REQUEST",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { systemPrompt: OUTLINE_SHAPE, userPrompt };
}
