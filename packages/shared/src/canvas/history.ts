import { z } from "zod";
import { idSchema } from "../schemas.js";
import { canvasDocumentSchema } from "./connection.js";
import { visualOperationBatchSchema } from "./operations.js";

/**
 * 3.6.15 versioning + branching contracts. Restore is copy-forward
 * (a new revision whose content equals the historical one); branches
 * are duplicate-backed artifacts stamped with branch metadata, so
 * the Artifact Versioning Engine remains the only revision system.
 */

export const restoreCanvasRevisionRequestSchema = z
  .object({
    version: z.number().int().min(1),
    expectedRevision: z.number().int().min(1),
  })
  .strict();
export type RestoreCanvasRevisionRequestInput = z.infer<typeof restoreCanvasRevisionRequestSchema>;

export const branchCanvasRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
  })
  .strict();
export type BranchCanvasRequestInput = z.infer<typeof branchCanvasRequestSchema>;

export const setRevisionLabelRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(200),
  })
  .strict();
export type SetRevisionLabelRequestInput = z.infer<typeof setRevisionLabelRequestSchema>;

export const canvasDiffElementRefSchema = z.object({
  id: idSchema,
  label: z.string().max(500),
});
export const canvasDiffChangeSchema = z.object({
  id: idSchema,
  label: z.string().max(500),
  fields: z.array(z.string().max(100)).max(50),
});
export const canvasDocumentDiffSchema = z.object({
  addedElements: z.array(canvasDiffElementRefSchema),
  removedElements: z.array(canvasDiffElementRefSchema),
  changedElements: z.array(canvasDiffChangeSchema),
  addedConnections: z.array(canvasDiffElementRefSchema),
  removedConnections: z.array(canvasDiffElementRefSchema),
  changedConnections: z.array(canvasDiffChangeSchema),
});
export type CanvasDocumentDiffDto = z.infer<typeof canvasDocumentDiffSchema>;

export const compareCanvasesRequestSchema = z
  .object({
    leftCanvasId: idSchema,
    rightCanvasId: idSchema,
  })
  .strict();
export type CompareCanvasesRequestInput = z.infer<typeof compareCanvasesRequestSchema>;

export const adoptElementsPreviewRequestSchema = z
  .object({
    sourceCanvasId: idSchema,
    elementIds: z.array(idSchema).max(500).default([]),
    connectionIds: z.array(idSchema).max(1000).default([]),
  })
  .strict();
export type AdoptElementsPreviewRequestInput = z.infer<typeof adoptElementsPreviewRequestSchema>;

export const adoptElementsPreviewSchema = z.object({
  baseRevision: z.number().int().min(1),
  batch: visualOperationBatchSchema,
  previewDocument: canvasDocumentSchema,
  summary: z.string().max(2000),
});
export type AdoptElementsPreviewDto = z.infer<typeof adoptElementsPreviewSchema>;

export const canvasBranchSummarySchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  title: z.string().min(1).max(300),
  branchName: z.string().max(200).nullable(),
  branchOfArtifactId: idSchema.nullable(),
  currentRevision: z.number().int().min(1),
  updatedAt: z.string().min(1),
});
export type CanvasBranchSummary = z.infer<typeof canvasBranchSummarySchema>;
