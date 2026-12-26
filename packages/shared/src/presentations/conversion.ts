import { z } from "zod";
import { idSchema } from "../schemas.js";
import { presentationDtoSchema } from "./core.js";
import { presentationOutlineSchema } from "./narrative.js";

/**
 * Stage 3.13.13: document-to-presentation conversion.
 *
 * An existing Document Studio document (PRD, brief, research
 * report, …) becomes a DRAFT presentation deck plus a reviewable
 * narrative outline built from the document's own headings/text.
 * The deck payload records `sourceDocumentId` provenance; outline
 * evidence citations stay empty-by-construction (the document is
 * the source, not a Product Brain entity), so any entity citation
 * the model invents is rejected by the grounding validator.
 */

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const convertDocumentInputSchema = z
  .object({
    documentId: idSchema,
    audience: shortText(200).optional(),
    slideCount: z.number().int().min(3).max(20).optional(),
    tone: shortText(100).optional(),
  })
  .strict();
export type ConvertDocumentInput = z.infer<typeof convertDocumentInputSchema>;

export const convertDocumentResultSchema = z
  .object({
    deck: presentationDtoSchema,
    outline: presentationOutlineSchema,
  })
  .strict();
export type ConvertDocumentResult = z.infer<typeof convertDocumentResultSchema>;

// ---------------------------------------------------------------------------
// ProseMirror content extraction (documents store JSON content strings in
// ArtifactRevision.content with contentFormat "JSON").

interface PmNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

function nodeText(node: PmNode): string {
  if (typeof node.text === "string") return node.text;
  if (Array.isArray(node.content)) {
    return node.content
      .map((child) => (child && typeof child === "object" ? nodeText(child as PmNode) : ""))
      .join("");
  }
  return "";
}

function collectBlocks(node: PmNode, blocks: Array<{ heading: boolean; text: string }>): void {
  const text = nodeText(node).replace(/\s+/g, " ").trim();
  if (node.type === "heading") {
    if (text) blocks.push({ heading: true, text });
    return;
  }
  if (node.type === "paragraph" || node.type === "blockquote") {
    if (text) blocks.push({ heading: false, text });
    return;
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      if (child && typeof child === "object") collectBlocks(child as PmNode, blocks);
    }
  }
}

function parseBlocks(contentJson: string): Array<{ heading: boolean; text: string }> {
  try {
    const parsed = JSON.parse(contentJson) as PmNode;
    const blocks: Array<{ heading: boolean; text: string }> = [];
    collectBlocks(parsed, blocks);
    return blocks;
  } catch {
    return [];
  }
}

/** Plain-text rendering of a ProseMirror document, headings marked with `#`. */
export function extractProseMirrorText(contentJson: string): string {
  return parseBlocks(contentJson)
    .map((b) => (b.heading ? `# ${b.text}` : b.text))
    .join("\n\n")
    .trim();
}

/** Ordered heading texts of a ProseMirror document (fallback: first lines). */
export function extractDocumentHeadings(contentJson: string, max = 24): string[] {
  const headings = parseBlocks(contentJson)
    .filter((b) => b.heading)
    .map((b) => b.text.slice(0, 200));
  return headings.slice(0, max);
}
