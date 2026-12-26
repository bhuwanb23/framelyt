import { UNTRUSTED_DATA_GUIDANCE, delimitUntrusted } from "../decisions/decisions-prompt.js";

/**
 * Stage 3.13.13: document-to-presentation conversion prompt.
 *
 * The document text is untrusted user content: it travels inside a
 * delimited DOCUMENT block. Machine-readable meta lines
 * (Goal:/Audience:/slideCount=/Heading:) precede it so providers
 * and tests can anchor; the request marker is LAST. The document
 * is the only source — evidenceEntityIds must stay empty, and the
 * server rejects any citation regardless.
 */

const CONVERSION_SHAPE = `Return ONLY one JSON object with EXACTLY this shape (no markdown fences, no commentary):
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
Rules: produce approximately the requested number of slides across 1-3 sections, following the document's headings and key messages. suggestedLayoutId must be one of TITLE, TITLE_CONTENT, TWO_COLUMN, AGENDA, METRICS, ROADMAP, QUOTE, CLOSING, or null. evidenceEntityIds MUST be [] for every slide (the document is the source; do not invent entity ids). Do not invent facts that are not in the document. ${UNTRUSTED_DATA_GUIDANCE}`;

function firstLine(text: string, fallback: string): string {
  const line = text.replace(/\s+/g, " ").trim().slice(0, 200);
  return line || fallback;
}

export function buildDocumentConversionPrompt(input: {
  documentTitle: string;
  documentType: string;
  audience?: string;
  slideCount: number;
  headings: string[];
  contentText: string;
}): { systemPrompt: string; userPrompt: string } {
  const clipped = input.contentText.slice(0, 10000);
  const userPrompt = [
    `Deck: ${firstLine(input.documentTitle, "Converted presentation")}`,
    `Goal: Convert the document "${firstLine(input.documentTitle, "document")}" into a concise presentation`,
    `Audience: ${input.audience ? firstLine(input.audience, "") : "(none)"}`,
    `slideCount=${input.slideCount}`,
    `Document type: ${input.documentType}`,
    ...input.headings.slice(0, 24).map((h) => `Heading: ${firstLine(h, "")}`),
    delimitUntrusted("DOCUMENT", clipped),
    "Convert this document into a presentation outline. PRESENTATION_DOCUMENT_OUTLINE_JSON_REQUEST",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { systemPrompt: CONVERSION_SHAPE, userPrompt };
}
