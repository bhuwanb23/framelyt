import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { canvasDocumentSchema } from "./connection.js";
import { canvasTypeSchema, canvasRendererTypeSchema, canvasBackgroundSchema } from "./types.js";
import { artifactStatusSchema } from "../artifacts.js";

/**
 * 3.6.1/3.6.2 canvas service contracts.
 *
 * Mirrors the Artifact Engine's optimistic-concurrency model: saves carry
 * `expectedRevision`; a stale write is a 409, never a silent overwrite.
 * The canvas `id` is the Canvas row id; `artifactId` joins the Artifact
 * whose immutable revisions hold the document JSON.
 */
export const canvasDtoSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  projectId: idSchema,
  title: z.string().min(1).max(300),
  canvasType: canvasTypeSchema,
  rendererType: canvasRendererTypeSchema,
  status: artifactStatusSchema,
  currentRevision: z.number().int().min(1),
  document: canvasDocumentSchema,
  createdBy: idSchema,
  updatedBy: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type CanvasDto = z.infer<typeof canvasDtoSchema>;

export const canvasSummaryDtoSchema = z.object({
  id: idSchema,
  artifactId: idSchema,
  projectId: idSchema,
  title: z.string().min(1).max(300),
  canvasType: canvasTypeSchema,
  rendererType: canvasRendererTypeSchema,
  status: artifactStatusSchema,
  currentRevision: z.number().int().min(1),
  updatedAt: timestampSchema,
});
export type CanvasSummaryDto = z.infer<typeof canvasSummaryDtoSchema>;

export const createCanvasRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    canvasType: canvasTypeSchema.default("FREEFORM"),
    rendererType: canvasRendererTypeSchema.optional(),
    document: canvasDocumentSchema.optional(),
    background: canvasBackgroundSchema.optional(),
  })
  .strict();
export type CreateCanvasRequestInput = z.infer<typeof createCanvasRequestSchema>;

export const updateCanvasRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    canvasType: canvasTypeSchema.optional(),
    rendererType: canvasRendererTypeSchema.optional(),
    status: artifactStatusSchema.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required." });
export type UpdateCanvasRequestInput = z.infer<typeof updateCanvasRequestSchema>;

export const saveCanvasRevisionRequestSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
    document: canvasDocumentSchema,
    label: z.string().trim().max(200).optional(),
  })
  .strict();
export type SaveCanvasRevisionRequestInput = z.infer<typeof saveCanvasRevisionRequestSchema>;

export const saveCanvasRevisionResponseSchema = z.object({
  canvas: canvasDtoSchema,
});
export type SaveCanvasRevisionResponse = z.infer<typeof saveCanvasRevisionResponseSchema>;

export const duplicateCanvasRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type DuplicateCanvasRequestInput = z.infer<typeof duplicateCanvasRequestSchema>;

export const canvasRevisionDetailSchema = z.object({
  version: z.number().int().min(1),
  label: z.string().nullable(),
  document: canvasDocumentSchema,
  createdBy: idSchema,
  createdAt: timestampSchema,
});
export type CanvasRevisionDetail = z.infer<typeof canvasRevisionDetailSchema>;

export const canvasRevisionSummarySchema = z.object({
  version: z.number().int().min(1),
  label: z.string().nullable(),
  createdBy: idSchema,
  createdAt: timestampSchema,
  sizeBytes: z.number().int().min(0),
});
export type CanvasRevisionSummary = z.infer<typeof canvasRevisionSummarySchema>;
