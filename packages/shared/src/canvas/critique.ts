import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * 3.6.19 AI visual critique contracts. Deterministic diagram-quality
 * issues (3.6.17) and AI findings share one finding shape; AI output
 * is explicitly candidate-grade — the disclaimer rides every
 * response (blueprint example: edge cases are suggestions to
 * investigate, not verified requirements).
 */

export const critiqueCategorySchema = z.enum([
  "MISSING_STEPS",
  "INVALID_DEPENDENCIES",
  "UNCLEAR_TRANSITIONS",
  "DUPLICATE_FLOWS",
  "CONTRADICTORY_PATHS",
  "ACCESSIBILITY",
  "REQUIREMENT_COVERAGE",
  "UX_FRICTION",
  "TECHNICAL_FEASIBILITY",
  "STRUCTURAL",
]);
export type CritiqueCategory = z.infer<typeof critiqueCategorySchema>;

export const critiqueSeveritySchema = z.enum(["info", "warning", "error"]);
export type CritiqueSeverity = z.infer<typeof critiqueSeveritySchema>;

export const critiqueFindingSchema = z.object({
  id: z.string().trim().min(1).max(200),
  category: critiqueCategorySchema,
  severity: critiqueSeveritySchema,
  elementIds: z.array(idSchema).max(50),
  message: z.string().trim().min(1).max(2000),
  evidence: z.string().trim().max(2000).optional(),
  suggestion: z.string().trim().max(2000).optional(),
  source: z.enum(["AI", "DETERMINISTIC"]),
  resolved: z.boolean().default(false),
});
export type CritiqueFinding = z.infer<typeof critiqueFindingSchema>;

/** Model output shape (server merges + persists). */
export const critiqueAiOutputSchema = z
  .object({
    findings: z
      .array(
        z.object({
          category: critiqueCategorySchema,
          severity: critiqueSeveritySchema.default("warning"),
          elementIds: z.array(idSchema).max(50).default([]),
          message: z.string().trim().min(1).max(2000),
          evidence: z.string().trim().max(2000).optional(),
          suggestion: z.string().trim().max(2000).optional(),
        }),
      )
      .max(100)
      .default([]),
  })
  .strict();
export type CritiqueAiOutput = z.infer<typeof critiqueAiOutputSchema>;

export const critiqueCanvasRequestSchema = z
  .object({
    prompt: z.string().trim().max(2000).optional(),
    provider: z.string().trim().min(1).max(100).optional(),
    model: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type CritiqueCanvasRequestInput = z.infer<typeof critiqueCanvasRequestSchema>;

export const critiqueReportSchema = z.object({
  id: idSchema,
  canvasId: idSchema,
  findings: z.array(critiqueFindingSchema).max(500),
  disclaimer: z.string().min(1).max(500),
  createdAt: timestampSchema,
});
export type CritiqueReportDto = z.infer<typeof critiqueReportSchema>;

export const resolveCritiqueFindingsRequestSchema = z
  .object({
    findingIds: z.array(z.string().trim().min(1).max(200)).min(1).max(500),
    resolved: z.boolean(),
  })
  .strict();
export type ResolveCritiqueFindingsRequestInput = z.infer<
  typeof resolveCritiqueFindingsRequestSchema
>;

export const CRITIQUE_DISCLAIMER =
  "Findings are AI-suggested candidates to investigate, not verified product requirements. Confirm against Product Brain evidence before acting.";
