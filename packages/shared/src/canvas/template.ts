import { z } from "zod";
import { canvasTypeSchema, canvasRendererTypeSchema } from "./types.js";

/**
 * 3.6.1 template contracts (library lands in 3.6.7).
 *
 * A template is a pure builder in the API that returns a validated
 * CanvasDocument; the shared contract only names templates and carries
 * the instantiate request, so the gallery can be built against a stable
 * shape before all twelve builders exist.
 */
export const canvasTemplateSummarySchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000),
  canvasType: canvasTypeSchema,
  rendererType: canvasRendererTypeSchema,
});
export type CanvasTemplateSummary = z.infer<typeof canvasTemplateSummarySchema>;

export const instantiateCanvasFromTemplateRequestSchema = z
  .object({
    templateId: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(300),
  })
  .strict();
export type InstantiateCanvasFromTemplateRequestInput = z.infer<
  typeof instantiateCanvasFromTemplateRequestSchema
>;
