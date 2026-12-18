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
  // 3.4.16: reviewer requested changes; document goes back for revision.
  "CHANGES_REQUESTED",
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

// --- AI document generation (3.4.6) --------------------------------------
// The model returns section/paragraph text plus references and assumptions;
// the server assembles and validates ProseMirror JSON. Raw model node trees
// are never persisted.

// Model-output schemas strip unknown keys (providers may add fields);
// client request schemas below stay strict.
export const generatedSectionSchema = z.object({
  heading: shortText,
  level: z.number().int().min(1).max(3).default(2),
  paragraphs: z.array(z.string().trim().min(1).max(4000)).min(1).max(30),
});
export type GeneratedSection = z.infer<typeof generatedSectionSchema>;

export const generatedReferenceSchema = z.object({
  label: shortText,
  sourceId: idSchema.nullable().optional(),
});
export type GeneratedReference = z.infer<typeof generatedReferenceSchema>;

export const generateDocumentOutputSchema = z.object({
  title: shortText,
  sections: z.array(generatedSectionSchema).min(1).max(40),
  references: z.array(generatedReferenceSchema).max(50).default([]),
  assumptions: z.array(z.string().trim().min(1).max(1000)).max(50).default([]),
});
export type GenerateDocumentOutput = z.infer<typeof generateDocumentOutputSchema>;

export const generateSectionOutputSchema = z.object({
  paragraphs: z.array(z.string().trim().min(1).max(4000)).min(1).max(30),
});
export type GenerateSectionOutput = z.infer<typeof generateSectionOutputSchema>;

export const generateDocumentRequestSchema = z
  .object({
    prompt: z.string().trim().min(1).max(2000),
    documentType: documentTypeSchema.optional(),
    templateId: idSchema.optional(),
    sourceArtifactIds: z.array(idSchema).max(10).default([]),
    title: shortText.optional(),
  })
  .strict();
export type GenerateDocumentRequestInput = z.input<typeof generateDocumentRequestSchema>;

export const generateDocumentPreviewDtoSchema = z.object({
  title: shortText,
  documentType: documentTypeSchema,
  content: artifactContentSchema,
  references: z.array(generatedReferenceSchema),
  assumptions: z.array(z.string()),
  templateId: idSchema.nullable(),
});
export type GenerateDocumentPreviewDto = z.infer<typeof generateDocumentPreviewDtoSchema>;

export const generateSectionRequestSchema = z
  .object({
    heading: shortText,
    instruction: z.string().trim().max(1000).optional(),
  })
  .strict();
export type GenerateSectionRequestInput = z.input<typeof generateSectionRequestSchema>;

export const generateSectionResultDtoSchema = z.object({
  heading: shortText,
  paragraphs: z.array(z.string()),
});
export type GenerateSectionResultDto = z.infer<typeof generateSectionResultDtoSchema>;

/** Assemble validated generation output into a ProseMirror doc JSON string. */
export function generatedOutputToProseMirrorDocString(
  sections: GeneratedSection[],
  idFactory: () => string,
): string {
  const content: ProseMirrorNode[] = [];
  const textNode = (text: string): ProseMirrorNode => ({ type: "text", text });
  for (const section of sections) {
    content.push({
      type: "heading",
      attrs: { level: section.level ?? 2 },
      content: [textNode(section.heading)],
    });
    for (const paragraph of section.paragraphs) {
      content.push({ type: "paragraph", content: [textNode(paragraph)] });
    }
  }
  return JSON.stringify(assignBlockIds({ type: "doc", content }, idFactory));
}

// --- Inline AI editing (3.4.7) -------------------------------------------
// AI returns structured edit operations against stable block ids — never
// unrestricted HTML. Suggestions are staged (StagedChanges/Approvals);
// accepting applies the assembled document as one new revision.

export const proseMirrorNodeSchema: z.ZodType<ProseMirrorNode> = z.lazy(() =>
  z.object({
    type: z.string().trim().min(1).max(100),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(proseMirrorNodeSchema).max(500).optional(),
    text: z.string().max(10000).optional(),
    marks: z
      .array(
        z.object({
          type: z.string().trim().min(1).max(100),
          attrs: z.record(z.string(), z.unknown()).optional(),
        }),
      )
      .max(20)
      .optional(),
  }),
);

export const documentEditOpSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("replace_block"),
    blockId: idSchema,
    node: proseMirrorNodeSchema,
  }),
  z.object({
    type: z.literal("insert_after"),
    blockId: idSchema,
    node: proseMirrorNodeSchema,
  }),
  z.object({
    type: z.literal("delete_block"),
    blockId: idSchema,
  }),
]);
export type DocumentEditOp = z.infer<typeof documentEditOpSchema>;

export const documentEditActionSchema = z.enum([
  "REWRITE",
  "EXPAND",
  "SHORTEN",
  "CLARIFY",
  "CRITIQUE",
  "SUMMARIZE",
  "TRANSLATE",
  "EXAMPLES",
  "ACCEPTANCE_CRITERIA",
  "ASSUMPTIONS",
  "TECHNICAL_PRECISION",
  "AUDIENCE",
]);
export type DocumentEditAction = z.infer<typeof documentEditActionSchema>;

export const suggestEditRequestSchema = z
  .object({
    blockIds: z.array(idSchema).min(1).max(20),
    baseRevision: z.number().int().min(1),
    action: documentEditActionSchema,
    instruction: z.string().trim().max(1000).optional(),
  })
  .strict();
export type SuggestEditRequestInput = z.input<typeof suggestEditRequestSchema>;

export const documentEditOpResultSchema = z.object({
  type: z.enum(["replace_block", "insert_after", "delete_block"]),
  blockId: idSchema,
  node: proseMirrorNodeSchema.optional(),
  beforeText: z.string(),
  afterText: z.string(),
});
export type DocumentEditOpResult = z.infer<typeof documentEditOpResultSchema>;

export const suggestEditResultDtoSchema = z.object({
  stagedChangeId: idSchema,
  baseRevision: z.number().int().min(1),
  ops: z.array(documentEditOpResultSchema).min(1),
});
export type SuggestEditResultDto = z.infer<typeof suggestEditResultDtoSchema>;

export const reviseSuggestionRequestSchema = z
  .object({
    stagedChangeId: idSchema,
    ops: z.array(documentEditOpSchema).min(1).max(20),
  })
  .strict();
export type ReviseSuggestionRequestInput = z.input<typeof reviseSuggestionRequestSchema>;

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

// ---------------------------------------------------------------------------
// Stage 3.4.9: Product Brain reference nodes.
// A `reference` block node links the document to a Product Brain entity.
// attrs: { entityId, entityType?, label? }.
// ---------------------------------------------------------------------------

export interface ProseMirrorNodeLike {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  content?: ProseMirrorNodeLike[];
}

export interface ReferenceInfo {
  blockId: string;
  entityId: string;
  entityType: string | null;
  label: string;
  /** 3.4.14: entity version stamped at last save (null = never stamped). */
  entityVersion: number | null;
}

export interface CitationInfo extends ReferenceInfo {
  sourceVersion: number | null;
  sourceLocation: string | null;
  excerpt: string | null;
}

export interface EmbedInfo {
  blockId: string;
  artifactId: string;
  pinnedVersion: number | null;
  label: string | null;
}

/** Plain text of a ProseMirror subtree (leaf text joined with spaces). */
export function proseMirrorNodeText(node: ProseMirrorNodeLike): string {
  if (typeof node.text === "string" && node.text) return node.text;
  const parts: string[] = [];
  for (const child of node.content ?? []) {
    const t = proseMirrorNodeText(child);
    if (t) parts.push(t);
  }
  return parts.join(" ");
}

function walkNodes(node: ProseMirrorNodeLike, visit: (n: ProseMirrorNodeLike) => void): void {
  visit(node);
  for (const child of node.content ?? []) walkNodes(child, visit);
}

function nodeBlockId(node: ProseMirrorNodeLike): string {
  const id = node.attrs?.id;
  return typeof id === "string" ? id : "";
}

/** All `reference` block nodes (includes citation variants). */
export function collectReferences(doc: ProseMirrorNodeLike): ReferenceInfo[] {
  const out: ReferenceInfo[] = [];
  walkNodes(doc, (n) => {
    if (n.type !== "reference") return;
    const rawEntityVersion = n.attrs?.entityVersion;
    out.push({
      blockId: nodeBlockId(n),
      entityId: typeof n.attrs?.entityId === "string" ? n.attrs.entityId : "",
      entityType: typeof n.attrs?.entityType === "string" ? n.attrs.entityType : null,
      label: typeof n.attrs?.label === "string" ? n.attrs.label : "",
      entityVersion:
        typeof rawEntityVersion === "number" && Number.isFinite(rawEntityVersion)
          ? rawEntityVersion
          : null,
    });
  });
  return out;
}

/** Citation variant of a reference node: carries excerpt and/or sourceVersion. */
export function collectCitations(doc: ProseMirrorNodeLike): CitationInfo[] {
  const out: CitationInfo[] = [];
  walkNodes(doc, (n) => {
    if (n.type !== "reference") return;
    const excerpt = typeof n.attrs?.excerpt === "string" ? n.attrs.excerpt : null;
    const rawVersion = n.attrs?.sourceVersion;
    const sourceVersion =
      typeof rawVersion === "number" && Number.isFinite(rawVersion) ? rawVersion : null;
    if (!excerpt && sourceVersion === null) return;
    const rawEntityVersion = n.attrs?.entityVersion;
    out.push({
      blockId: nodeBlockId(n),
      entityId: typeof n.attrs?.entityId === "string" ? n.attrs.entityId : "",
      entityType: typeof n.attrs?.entityType === "string" ? n.attrs.entityType : null,
      label: typeof n.attrs?.label === "string" ? n.attrs.label : "",
      entityVersion:
        typeof rawEntityVersion === "number" && Number.isFinite(rawEntityVersion)
          ? rawEntityVersion
          : null,
      sourceVersion,
      sourceLocation: typeof n.attrs?.sourceLocation === "string" ? n.attrs.sourceLocation : null,
      excerpt,
    });
  });
  return out;
}

/** All `embeddedArtifact` block nodes (3.4.11). */
export function collectEmbeds(doc: ProseMirrorNodeLike): EmbedInfo[] {
  const out: EmbedInfo[] = [];
  walkNodes(doc, (n) => {
    if (n.type !== "embeddedArtifact") return;
    const rawPinned = n.attrs?.pinnedVersion;
    out.push({
      blockId: nodeBlockId(n),
      artifactId: typeof n.attrs?.artifactId === "string" ? n.attrs.artifactId : "",
      pinnedVersion: typeof rawPinned === "number" && Number.isFinite(rawPinned) ? rawPinned : null,
      label: typeof n.attrs?.label === "string" ? n.attrs.label : null,
    });
  });
  return out;
}

export function referenceNode(entity: {
  id: string;
  type?: string | null;
  title: string;
}): ProseMirrorNodeLike {
  return {
    type: "reference",
    attrs: { entityId: entity.id, entityType: entity.type ?? null, label: entity.title },
  };
}

export function citationNode(input: {
  sourceId: string;
  label: string;
  sourceVersion?: number | null;
  sourceLocation?: string | null;
  excerpt?: string | null;
}): ProseMirrorNodeLike {
  return {
    type: "reference",
    attrs: {
      entityId: input.sourceId,
      label: input.label,
      sourceVersion: input.sourceVersion ?? null,
      sourceLocation: input.sourceLocation ?? null,
      excerpt: input.excerpt ?? null,
    },
  };
}

export function embedNode(input: {
  artifactId: string;
  pinnedVersion?: number | null;
  label?: string | null;
}): ProseMirrorNodeLike {
  return {
    type: "embeddedArtifact",
    attrs: {
      artifactId: input.artifactId,
      pinnedVersion: input.pinnedVersion ?? null,
      label: input.label ?? null,
    },
  };
}

/** Resolved reference (GET /documents/:id/references). Missing/cross-project → found:false. */
export const documentReferenceResolutionSchema = z.object({
  blockId: z.string(),
  entityId: z.string(),
  label: z.string(),
  found: z.boolean(),
  entityType: z.string().nullable(),
  title: z.string().nullable(),
  status: z.string().nullable(),
  version: z.number().int().min(0).nullable(),
});
export type DocumentReferenceResolutionDto = z.infer<typeof documentReferenceResolutionSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.10: evidence & citations.
// ---------------------------------------------------------------------------

export const citationStatusSchema = z.enum([
  "supported",
  "unsupported",
  "stale-version",
  "missing",
]);
export type CitationStatus = z.infer<typeof citationStatusSchema>;

export const citationResolutionSchema = z.object({
  blockId: z.string(),
  label: z.string(),
  sourceId: z.string(),
  sourceVersion: z.number().int().min(0).nullable(),
  currentVersion: z.number().int().min(0).nullable(),
  sourceLocation: z.string().nullable(),
  excerpt: z.string().nullable(),
  status: citationStatusSchema,
  sourceTitle: z.string().nullable(),
});
export type CitationResolutionDto = z.infer<typeof citationResolutionSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.11: embedded artifacts.
// ---------------------------------------------------------------------------

export const embedStateSchema = z.enum([
  "live",
  "pinned-current",
  "outdated",
  "missing",
  "forbidden",
]);
export type EmbedState = z.infer<typeof embedStateSchema>;

export const embedResolutionSchema = z.object({
  blockId: z.string(),
  artifactId: z.string(),
  pinnedVersion: z.number().int().min(0).nullable(),
  currentVersion: z.number().int().min(0).nullable(),
  title: z.string().nullable(),
  artifactType: z.string().nullable(),
  status: z.string().nullable(),
  state: embedStateSchema,
});
export type EmbedResolutionDto = z.infer<typeof embedResolutionSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.12: block-level compare + revision labels.
// ---------------------------------------------------------------------------

export interface BlockDiff {
  blockId: string;
  kind: "added" | "removed" | "modified";
  beforeText: string;
  afterText: string;
}

/**
 * Block-level diff of two ProseMirror docs, keyed by attrs.id.
 * Blocks without ids are matched by position among id-less blocks.
 */
export function diffProseMirrorBlocks(
  before: ProseMirrorNodeLike,
  after: ProseMirrorNodeLike,
): BlockDiff[] {
  const byId = (doc: ProseMirrorNodeLike) => {
    const map = new Map<string, ProseMirrorNodeLike>();
    const idless: ProseMirrorNodeLike[] = [];
    for (const child of doc.content ?? []) {
      const id = nodeBlockId(child);
      if (id) map.set(id, child);
      else idless.push(child);
    }
    return { map, idless };
  };
  const b = byId(before);
  const a = byId(after);
  const diffs: BlockDiff[] = [];
  const seen = new Set<string>();

  for (const [id, node] of a.map) {
    seen.add(id);
    const beforeNode = b.map.get(id);
    const afterText = proseMirrorNodeText(node);
    if (!beforeNode) {
      diffs.push({ blockId: id, kind: "added", beforeText: "", afterText });
    } else {
      const beforeText = proseMirrorNodeText(beforeNode);
      if (beforeText !== afterText) {
        diffs.push({ blockId: id, kind: "modified", beforeText, afterText });
      }
    }
  }
  for (const [id, node] of b.map) {
    if (!seen.has(id)) {
      diffs.push({
        blockId: id,
        kind: "removed",
        beforeText: proseMirrorNodeText(node),
        afterText: "",
      });
    }
  }
  const idlessCount = Math.max(a.idless.length, b.idless.length);
  for (let i = 0; i < idlessCount; i++) {
    const beforeNode = b.idless[i];
    const afterNode = a.idless[i];
    const beforeText = beforeNode ? proseMirrorNodeText(beforeNode) : "";
    const afterText = afterNode ? proseMirrorNodeText(afterNode) : "";
    if (beforeText === afterText) continue;
    diffs.push({
      blockId: "",
      kind: !beforeNode ? "added" : !afterNode ? "removed" : "modified",
      beforeText,
      afterText,
    });
  }
  return diffs;
}

export const labelVersionRequestSchema = z
  .object({
    label: z.string().trim().max(200).nullable().optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();
export type LabelVersionRequestInput = z.infer<typeof labelVersionRequestSchema>;

export const labelVersionResultSchema = z.object({
  version: z.number().int().min(1),
  label: z.string().nullable(),
  note: z.string().nullable(),
});
export type LabelVersionResultDto = z.infer<typeof labelVersionResultSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.13: AI diff & review — partial apply of staged ops.
// ---------------------------------------------------------------------------

export const applyPartialRequestSchema = z
  .object({
    stagedChangeId: idSchema,
    opIndexes: z.array(z.number().int().min(0)).min(1).max(20),
    expectedBaseVersion: z.number().int().min(1),
  })
  .strict();
export type ApplyPartialRequestInput = z.infer<typeof applyPartialRequestSchema>;

export const applyPartialResultSchema = z.object({
  stagedChangeId: idSchema,
  appliedOpIndexes: z.array(z.number().int().min(0)),
  newRevision: z.number().int().min(1),
  state: z.literal("APPLIED"),
});
export type ApplyPartialResultDto = z.infer<typeof applyPartialResultSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.14: Living Documents impact scan (deterministic).
// ---------------------------------------------------------------------------

export const impactStateSchema = z.enum(["current", "stale", "missing", "unknown"]);
export type ImpactState = z.infer<typeof impactStateSchema>;

export const documentImpactEntrySchema = z.object({
  blockId: z.string(),
  kind: z.enum(["reference", "citation", "embed"]),
  title: z.string().nullable(),
  refId: z.string(),
  baselineVersion: z.number().int().min(0).nullable(),
  currentVersion: z.number().int().min(0).nullable(),
  state: impactStateSchema,
});
export type DocumentImpactEntryDto = z.infer<typeof documentImpactEntrySchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.15: Document Quality Intelligence. Findings carry evidence —
// never an aggregate score presented as objective truth.
// ---------------------------------------------------------------------------

export const qualityDimensionSchema = z.enum([
  "COMPLETENESS",
  "CLARITY",
  "TESTABILITY",
  "CONSISTENCY",
  "EVIDENCE",
  "SCOPE",
  "FEASIBILITY",
  "TRACEABILITY",
  "FRESHNESS",
  "READABILITY",
]);
export type QualityDimension = z.infer<typeof qualityDimensionSchema>;

export const qualitySeveritySchema = z.enum(["error", "warning", "info"]);
export type QualitySeverity = z.infer<typeof qualitySeveritySchema>;

export const qualityFindingSchema = z.object({
  id: z.string().min(1),
  dimension: qualityDimensionSchema,
  severity: qualitySeveritySchema,
  blockId: z.string().nullable(),
  message: z.string().min(1),
  evidence: z.string(),
  suggestion: z.string().nullable(),
  source: z.enum(["deterministic", "ai"]),
});
export type QualityFindingDto = z.infer<typeof qualityFindingSchema>;

export const qualityReportSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  createdAt: timestampSchema,
  findings: z.array(qualityFindingSchema),
  resolvedFindingIds: z.array(z.string()),
});
export type QualityReportDto = z.infer<typeof qualityReportSchema>;

export const runQualityReportRequestSchema = z
  .object({
    includeAi: z.boolean().default(false),
  })
  .strict();
export type RunQualityReportRequestInput = z.infer<typeof runQualityReportRequestSchema>;

export const resolveFindingRequestSchema = z
  .object({
    findingId: z.string().min(1).max(200),
    resolved: z.boolean(),
  })
  .strict();
export type ResolveFindingRequestInput = z.infer<typeof resolveFindingRequestSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.16: comments & review workflows. Flat DTO list; clients thread
// by parentId. Mentions are raw @-tokens parsed from the body.
// ---------------------------------------------------------------------------

export const documentCommentSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  blockId: z.string().nullable(),
  parentId: idSchema.nullable(),
  authorId: idSchema,
  body: z.string(),
  mentions: z.array(z.string()),
  resolved: z.boolean(),
  resolvedById: idSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type DocumentCommentDto = z.infer<typeof documentCommentSchema>;

export const createCommentRequestSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    blockId: z.string().trim().min(1).max(100).nullable().optional(),
  })
  .strict();
export type CreateCommentRequestInput = z.infer<typeof createCommentRequestSchema>;

export const replyCommentRequestSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
  })
  .strict();
export type ReplyCommentRequestInput = z.infer<typeof replyCommentRequestSchema>;

export const resolveCommentRequestSchema = z
  .object({
    resolved: z.boolean(),
  })
  .strict();
export type ResolveCommentRequestInput = z.infer<typeof resolveCommentRequestSchema>;

// ---------------------------------------------------------------------------
// 3.4.17: document export & import. Export renders canonical PM JSON to
// external formats; import converts external content back into PM JSON
// blocks (HTML is extract-only, so scripts/handlers never enter stored
// content). Binary formats (docx/pdf import) travel base64-encoded in
// JSON — no multipart upload path exists in this API.
// ---------------------------------------------------------------------------

export const documentExportFormatSchema = z.enum(["pdf", "docx", "markdown", "html", "text"]);
export type DocumentExportFormat = z.infer<typeof documentExportFormatSchema>;

export const exportDocumentRequestSchema = z
  .object({
    format: documentExportFormatSchema,
  })
  .strict();
export type ExportDocumentRequestInput = z.infer<typeof exportDocumentRequestSchema>;

export const documentExportResultSchema = z.object({
  artifactId: idSchema,
  format: documentExportFormatSchema,
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  byteCount: z.number().int().min(0),
});
export type DocumentExportResultDto = z.infer<typeof documentExportResultSchema>;

export const documentImportFormatSchema = z.enum(["markdown", "docx", "html", "text", "pdf"]);
export type DocumentImportFormat = z.infer<typeof documentImportFormatSchema>;

/** Raw text/Markdown/HTML payload cap (characters) for JSON imports. */
export const IMPORT_TEXT_MAX_CHARS = 1_500_000;
/** Base64 payload cap (characters) for binary docx/pdf imports. */
export const IMPORT_FILE_MAX_CHARS = 2_000_000;

export const importDocumentRequestSchema = z
  .object({
    format: documentImportFormatSchema,
    title: z.string().trim().min(1).max(200).optional(),
    content: z.string().max(IMPORT_TEXT_MAX_CHARS).optional(),
    fileBase64: z.string().max(IMPORT_FILE_MAX_CHARS).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.content) || Boolean(v.fileBase64), {
    message: "Provide either content (text formats) or fileBase64 (docx/pdf).",
  });
export type ImportDocumentRequestInput = z.infer<typeof importDocumentRequestSchema>;

export const importDocumentResultSchema = z.object({
  artifactId: idSchema,
  title: z.string().min(1),
  format: documentImportFormatSchema,
  blockCount: z.number().int().min(0),
});
export type ImportDocumentResultDto = z.infer<typeof importDocumentResultSchema>;

// ---------------------------------------------------------------------------
// Stage 3.4.18: lean Document Branches (duplicate-backed, read-only compare,
// no automatic merge — applying changes back uses the suggest-edit pipeline).
// ---------------------------------------------------------------------------

export const createDocumentBranchRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
  })
  .strict();
export type CreateDocumentBranchInput = z.infer<typeof createDocumentBranchRequestSchema>;

export const documentBranchSchema = z.object({
  documentId: idSchema,
  artifactId: idSchema,
  title: z.string().min(1),
  branchName: z.string().nullable(),
  branchOfArtifactId: idSchema.nullable(),
  status: documentStatusSchema,
  updatedAt: z.string().min(1),
});
export type DocumentBranchDto = z.infer<typeof documentBranchSchema>;

export const documentBranchCompareSchema = z.object({
  source: z.object({ artifactId: idSchema, title: z.string().min(1) }),
  branch: z.object({
    artifactId: idSchema,
    title: z.string().min(1),
    branchName: z.string().nullable(),
  }),
  diffs: z.array(
    z.object({
      blockId: z.string().min(1),
      kind: z.enum(["added", "removed", "modified"]),
      beforeText: z.string(),
      afterText: z.string(),
    }),
  ),
});
export type DocumentBranchCompareDto = z.infer<typeof documentBranchCompareSchema>;
