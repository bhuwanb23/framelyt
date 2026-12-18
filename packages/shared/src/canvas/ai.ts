import { z } from "zod";
import { idSchema } from "../schemas.js";
import { canvasDocumentSchema } from "./connection.js";
import { canvasTypeSchema, canvasRendererTypeSchema } from "./types.js";
import { nodeKindSchema } from "./element.js";
import { visualOperationSchema } from "./operations.js";
import { documentTypeSchema } from "../documents.js";

/**
 * 3.6.8–3.6.14 AI + linking contracts. The safety model (blueprint
 * §12–§14): the model never emits raw element JSON for generation —
 * it returns keyed nodes/edges and the server assembles/validates —
 * and edits arrive as VisualOperationBatches previewed before apply,
 * always against a `baseRevision`. Previews persist nothing.
 */

const shortText = (max: number) => z.string().trim().max(max);
const aiSelectionFields = {
  provider: z.string().trim().min(1).max(100).optional(),
  model: z.string().trim().min(1).max(200).optional(),
};

// --- 3.6.8 generation -------------------------------------------------------

export const generateDiagramRequestSchema = z
  .object({
    prompt: z.string().trim().min(1).max(4000),
    title: shortText(300).optional(),
    canvasType: canvasTypeSchema.optional(),
    ...aiSelectionFields,
  })
  .strict();
export type GenerateDiagramRequestInput = z.infer<typeof generateDiagramRequestSchema>;

/** Model output shape for generation/conversion (assembled server-side). */
export const generatedNodeSchema = z
  .object({
    key: z.string().trim().min(1).max(100),
    label: z.string().trim().min(1).max(1000),
    nodeKind: nodeKindSchema.default("PROCESS"),
  })
  .strict();
export type GeneratedNode = z.infer<typeof generatedNodeSchema>;

export const generatedEdgeSchema = z
  .object({
    fromKey: z.string().trim().min(1).max(100),
    toKey: z.string().trim().min(1).max(100),
    label: shortText(1000).optional(),
    provenance: z.enum(["EXPLICIT", "INFERRED", "MISSING"]).optional(),
    sourceBlockId: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type GeneratedEdge = z.infer<typeof generatedEdgeSchema>;

export const generatedDiagramOutputSchema = z
  .object({
    canvasType: canvasTypeSchema.optional(),
    nodes: z.array(generatedNodeSchema).min(1).max(200),
    edges: z.array(generatedEdgeSchema).max(500),
    assumptions: z.array(shortText(1000)).max(50).default([]),
    sourceReferences: z.array(shortText(500)).max(50).default([]),
  })
  .strict();
export type GeneratedDiagramOutput = z.infer<typeof generatedDiagramOutputSchema>;

export const generateDiagramPreviewSchema = z.object({
  title: z.string().min(1).max(300),
  canvasType: canvasTypeSchema,
  rendererType: canvasRendererTypeSchema,
  document: canvasDocumentSchema,
  assumptions: z.array(z.string()).max(50),
  sourceReferences: z.array(z.string()).max(50),
  warnings: z.array(z.string()).max(100),
});
export type GenerateDiagramPreviewDto = z.infer<typeof generateDiagramPreviewSchema>;

// --- 3.6.9/3.6.10 editing + 3.6.12 refresh -----------------------------------

export const aiSelectionSchema = z
  .object({
    elementIds: z.array(idSchema).max(500).default([]),
    connectionIds: z.array(idSchema).max(500).default([]),
  })
  .strict();
export type AiSelection = z.infer<typeof aiSelectionSchema>;

export const aiEditPreviewRequestSchema = z
  .object({
    prompt: z.string().trim().min(1).max(4000),
    baseRevision: z.number().int().min(1),
    selection: aiSelectionSchema.optional(),
    ...aiSelectionFields,
  })
  .strict();
export type AiEditPreviewRequestInput = z.infer<typeof aiEditPreviewRequestSchema>;

/** Model output for edit/refresh: structured operations + human summary. */
export const aiEditOutputSchema = z
  .object({
    operations: z.array(visualOperationSchema).min(1).max(500),
    summary: shortText(2000).default(""),
    assumptions: z.array(shortText(1000)).max(50).default([]),
  })
  .strict();
export type AiEditOutput = z.infer<typeof aiEditOutputSchema>;

export const aiEditPreviewSchema = z.object({
  operations: z.array(visualOperationSchema).max(500),
  summary: z.string().max(2000),
  assumptions: z.array(z.string()).max(50),
  previewDocument: canvasDocumentSchema,
  baseRevision: z.number().int().min(1),
});
export type AiEditPreviewDto = z.infer<typeof aiEditPreviewSchema>;

export const aiRefreshPreviewRequestSchema = z
  .object({
    elementIds: z.array(idSchema).min(1).max(100),
    baseRevision: z.number().int().min(1),
    ...aiSelectionFields,
  })
  .strict();
export type AiRefreshPreviewRequestInput = z.infer<typeof aiRefreshPreviewRequestSchema>;

// --- 3.6.11 brain links -----------------------------------------------------

export const canvasLinkEntitySchema = z.object({
  id: idSchema,
  type: z.string().min(1).max(100),
  title: z.string().max(1000),
  status: z.string().max(100),
  version: z.number().int().min(0),
});

export const canvasLinkChangeSchema = z.object({
  versionFrom: z.number().int().min(0).nullable(),
  versionTo: z.number().int().min(0).nullable(),
  fields: z.array(z.string().max(200)).max(20),
});

export const canvasLinkDtoSchema = z.object({
  elementId: idSchema,
  entityType: z.string().max(100).nullable(),
  linkMode: z.enum(["LIVE", "PINNED"]).nullable(),
  referencedVersion: z.number().int().min(0).nullable(),
  lastSyncedVersion: z.number().int().min(0).nullable(),
  entity: canvasLinkEntitySchema.nullable(),
  broken: z.boolean(),
  stale: z.boolean(),
  latestChange: canvasLinkChangeSchema.nullable(),
});
export type CanvasLinkDto = z.infer<typeof canvasLinkDtoSchema>;

// --- 3.6.13 visual-to-artifact conversion -----------------------------------

export const canvasConversionKindSchema = z.enum([
  "FEATURE_LIST",
  "USER_STORIES",
  "FUNCTIONAL_REQUIREMENTS",
  "OPPORTUNITY_ASSESSMENT",
  "TECH_SPEC",
  "ROADMAP_CANDIDATES",
  "RESEARCH_THEMES",
  "IMPROVEMENT_OPPORTUNITIES",
]);
export type CanvasConversionKind = z.infer<typeof canvasConversionKindSchema>;

export const convertCanvasPreviewRequestSchema = z
  .object({
    conversionKind: canvasConversionKindSchema,
    elementIds: z.array(idSchema).max(500).optional(),
    title: shortText(300).optional(),
    ...aiSelectionFields,
  })
  .strict();
export type ConvertCanvasPreviewRequestInput = z.infer<typeof convertCanvasPreviewRequestSchema>;

export const convertCanvasPreviewSchema = z.object({
  title: z.string().min(1).max(300),
  conversionKind: canvasConversionKindSchema,
  documentType: documentTypeSchema,
  content: z.string().min(1),
  sourceElementIds: z.array(idSchema).max(500),
  assumptions: z.array(z.string()).max(50),
});
export type ConvertCanvasPreviewDto = z.infer<typeof convertCanvasPreviewSchema>;

export const convertCanvasApplyRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    conversionKind: canvasConversionKindSchema,
    documentType: documentTypeSchema,
    content: z.string().min(1).max(262144),
    sourceElementIds: z.array(idSchema).max(500),
  })
  .strict();
export type ConvertCanvasApplyRequestInput = z.infer<typeof convertCanvasApplyRequestSchema>;

// --- 3.6.14 artifact-to-canvas conversion -----------------------------------

export const fromArtifactPreviewRequestSchema = z
  .object({
    sourceArtifactId: idSchema,
    canvasType: canvasTypeSchema.optional(),
    title: shortText(300).optional(),
    ...aiSelectionFields,
  })
  .strict();
export type FromArtifactPreviewRequestInput = z.infer<typeof fromArtifactPreviewRequestSchema>;

export const fromArtifactPreviewSchema = generateDiagramPreviewSchema.extend({
  sourceArtifactId: idSchema,
});
export type FromArtifactPreviewDto = z.infer<typeof fromArtifactPreviewSchema>;
