import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { artifactContentSchema } from "./artifacts.js";

// Stage 3.4.2: Document Studio contracts.
// A Document is metadata 1:1 with an Artifact (extend, don't duplicate).
// Canonical content is ProseMirror-compatible JSON stored as a string in
// the artifact revision with contentFormat "JSON".

const shortText = z.string().trim().min(1).max(300);

export const documentTypeSchema = z.enum([
  "PRD",
  "PRODUCT_BRIEF",
  "FEATURE_SPEC",
  "TECHNICAL_SPEC",
  "RESEARCH_REPORT",
  "COMPETITOR_ANALYSIS",
  "PRODUCT_STRATEGY",
  "BUSINESS_CASE",
  "USER_STORIES",
  "RELEASE_PLAN",
  "MEETING_NOTES",
  "EXECUTIVE_SUMMARY",
  "CUSTOM",
]);
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const documentStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "PUBLISHED",
  "ARCHIVED",
]);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/**
 * Document status is authoritative; the artifact status derives from it
 * so explorer/AI behaviors keep working unchanged (ADR-3.4-3).
 */
export function artifactStatusForDocument(status: DocumentStatus): "DRAFT" | "ACTIVE" | "ARCHIVED" {
  switch (status) {
    case "ARCHIVED":
      return "ARCHIVED";
    case "DRAFT":
      return "DRAFT";
    default:
      return "ACTIVE";
  }
}

/** Summary DTO (list views): metadata only, no content. */
export const documentSummaryDtoSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  projectId: idSchema,
  workspaceId: idSchema,
  documentType: documentTypeSchema,
  title: shortText,
  status: documentStatusSchema,
  currentRevision: z.number().int().min(1),
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type DocumentSummaryDto = z.infer<typeof documentSummaryDtoSchema>;

/** Full DTO (single read): summary plus canonical ProseMirror JSON content. */
export const documentDtoSchema = documentSummaryDtoSchema.extend({
  contentFormat: z.literal("JSON"),
  content: artifactContentSchema,
});
export type DocumentDto = z.infer<typeof documentDtoSchema>;

export const createDocumentSchema = z
  .object({
    documentType: documentTypeSchema.default("CUSTOM"),
    title: shortText,
    content: artifactContentSchema.optional(),
  })
  .strict();
export type CreateDocumentInput = z.input<typeof createDocumentSchema>;

export const updateDocumentSchema = z
  .object({
    title: shortText.optional(),
    status: documentStatusSchema.optional(),
    content: artifactContentSchema.optional(),
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type UpdateDocumentInput = z.input<typeof updateDocumentSchema>;

export const duplicateDocumentSchema = z
  .object({
    title: shortText.optional(),
  })
  .strict();
export type DuplicateDocumentInput = z.input<typeof duplicateDocumentSchema>;

// --- ProseMirror JSON helpers (3.4.2) ------------------------------------
// Permissive structural validation: the editor (Tiptap) owns the exact
// schema; the server guarantees a doc-shaped tree whose block nodes carry
// stable unique ids so AI edits/comments/citations can address them.

export interface ProseMirrorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ProseMirrorNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  [key: string]: unknown;
}

/** Block node types that must carry a stable `attrs.id`. */
export const DOCUMENT_BLOCK_NODE_TYPES = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "taskList",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "table",
  "image",
  "callout",
  "reference",
  "embeddedArtifact",
]);

/** Parse a content string as a ProseMirror doc. Returns null when invalid. */
export function parseProseMirrorDoc(content: string): ProseMirrorNode | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const doc = parsed as ProseMirrorNode;
  if (doc.type !== "doc" || !Array.isArray(doc.content)) return null;
  return doc;
}

/** Collect every block id in document order (including duplicates). */
export function collectBlockIds(node: ProseMirrorNode, out: string[] = []): string[] {
  if (DOCUMENT_BLOCK_NODE_TYPES.has(node.type)) {
    const id = node.attrs?.id;
    out.push(typeof id === "string" ? id : "");
  }
  for (const child of node.content ?? []) collectBlockIds(child, out);
  return out;
}

/**
 * Validate block ids: every block node must have a non-empty string
 * `attrs.id`, unique across the document. Returns issue strings
 * (empty when valid).
 */
export function validateBlockIds(doc: ProseMirrorNode): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  const walk = (node: ProseMirrorNode): void => {
    if (DOCUMENT_BLOCK_NODE_TYPES.has(node.type)) {
      const id = node.attrs?.id;
      if (typeof id !== "string" || id.trim() === "") {
        issues.push(`Block ${node.type} is missing a stable attrs.id.`);
      } else if (seen.has(id)) {
        issues.push(`Duplicate block id "${id}".`);
      } else {
        seen.add(id);
      }
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(doc);
  return issues;
}

/** Return a deep copy with missing block ids filled by `idFactory`. */
export function assignBlockIds(doc: ProseMirrorNode, idFactory: () => string): ProseMirrorNode {
  const copy = JSON.parse(JSON.stringify(doc)) as ProseMirrorNode;
  const walk = (node: ProseMirrorNode): void => {
    if (DOCUMENT_BLOCK_NODE_TYPES.has(node.type)) {
      const id = node.attrs?.id;
      if (typeof id !== "string" || id.trim() === "") {
        node.attrs = { ...(node.attrs ?? {}), id: idFactory() };
      }
    }
    for (const child of node.content ?? []) walk(child);
  };
  walk(copy);
  return copy;
}

/** Default empty document (one empty paragraph) as a JSON string. */
export function emptyProseMirrorDocString(firstBlockId: string): string {
  return JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", attrs: { id: firstBlockId }, content: [] }],
  });
}

// --- Document templates (3.4.5) ------------------------------------------
// A template is a reusable section structure, not a document. Instantiating
// one substitutes {{variables}} and produces a normal document (with stable
// block ids) through the documents API.

export const templateSectionSchema = z
  .object({
    heading: shortText,
    level: z.number().int().min(1).max(3).default(2),
    guidance: z.string().trim().max(1000).optional(),
  })
  .strict();
export type TemplateSection = z.infer<typeof templateSectionSchema>;

export const documentTemplateDtoSchema = z.object({
  id: idSchema,
  workspaceId: idSchema.nullable(),
  key: z.string().trim().min(1).max(100),
  name: shortText,
  documentType: documentTypeSchema,
  description: z.string().trim().max(1000),
  sections: z.array(templateSectionSchema).min(1).max(40),
  variables: z.array(z.string().trim().min(1).max(60)).max(20),
  version: z.number().int().min(1),
  isBuiltIn: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type DocumentTemplateDto = z.infer<typeof documentTemplateDtoSchema>;

export const createTemplateSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9][a-z0-9-_]*$/, "key must be slug-like (a-z, 0-9, -, _) ")
      .optional(),
    name: shortText,
    documentType: documentTypeSchema.default("CUSTOM"),
    description: z.string().trim().max(1000).default(""),
    sections: z.array(templateSectionSchema).min(1).max(40),
    variables: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  })
  .strict();
export type CreateTemplateInput = z.input<typeof createTemplateSchema>;

export const updateTemplateSchema = z
  .object({
    name: shortText.optional(),
    documentType: documentTypeSchema.optional(),
    description: z.string().trim().max(1000).optional(),
    sections: z.array(templateSectionSchema).min(1).max(40).optional(),
    variables: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });
export type UpdateTemplateInput = z.input<typeof updateTemplateSchema>;

export const instantiateTemplateSchema = z
  .object({
    projectId: idSchema,
    title: shortText.optional(),
    variables: z.record(z.string().trim().min(1).max(60), z.string().trim().max(500)).default({}),
  })
  .strict();
export type InstantiateTemplateInput = z.input<typeof instantiateTemplateSchema>;

/** Replace {{name}} placeholders; unknown names stay visible as {{name}}. */
export function substituteTemplateVariables(
  text: string,
  variables: Record<string, string>,
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => variables[name] ?? whole);
}

/**
 * Build a ProseMirror doc (JSON string) from template sections: one heading
 * per section, an optional guidance paragraph under it, and one empty
 * paragraph to start writing in. Block ids are assigned via `idFactory`.
 */
export function templateToProseMirrorDocString(
  sections: TemplateSection[],
  variables: Record<string, string>,
  idFactory: () => string,
): string {
  const content: ProseMirrorNode[] = [];
  const textNode = (text: string): ProseMirrorNode => ({ type: "text", text });
  for (const section of sections) {
    content.push({
      type: "heading",
      attrs: { level: section.level ?? 2 },
      content: [textNode(substituteTemplateVariables(section.heading, variables))],
    });
    if (section.guidance) {
      content.push({
        type: "paragraph",
        content: [textNode(substituteTemplateVariables(section.guidance, variables))],
      });
    }
    content.push({ type: "paragraph", content: [] });
  }
  const doc = assignBlockIds({ type: "doc", content }, idFactory);
  return JSON.stringify(doc);
}
