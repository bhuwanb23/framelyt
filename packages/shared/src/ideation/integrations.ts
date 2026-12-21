import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { conceptEvidenceRefSchema } from "./core.js";

/**
 * Stage 3.7.14–3.7.16 integration contracts: evidence attach/health,
 * concept visualization, and concept-to-artifact conversion previews.
 * Conversion assembly is deterministic (no model call): previews show
 * exactly what apply will persist.
 */

export const attachEvidenceInputSchema = z
  .object({
    kind: z.enum(["ENTITY", "FINDING", "SOURCE", "ARTIFACT", "CANVAS"]),
    refId: idSchema,
    label: z.string().trim().max(240).optional(),
    note: z.string().trim().max(480).optional(),
  })
  .strict();
export type AttachEvidenceInput = z.infer<typeof attachEvidenceInputSchema>;

export const removeEvidenceInputSchema = z
  .object({
    kind: z.enum(["ENTITY", "FINDING", "SOURCE", "ARTIFACT", "CANVAS"]),
    refId: idSchema,
  })
  .strict();
export type RemoveEvidenceInput = z.infer<typeof removeEvidenceInputSchema>;

/** Deterministic staleness verdict per evidence link (3.7.15), computed at read time. */
export const evidenceHealthStatusSchema = z.enum(["FRESH", "STALE", "BROKEN"]);
export type EvidenceHealthStatus = z.infer<typeof evidenceHealthStatusSchema>;

export const evidenceHealthItemSchema = z
  .object({
    ref: conceptEvidenceRefSchema,
    status: evidenceHealthStatusSchema,
    detail: z.string().max(480),
  })
  .strict();
export type EvidenceHealthItem = z.infer<typeof evidenceHealthItemSchema>;

export const visualizeConceptInputSchema = z
  .object({
    canvasType: z.enum(["MIND_MAP", "OPPORTUNITY_TREE"]).default("MIND_MAP"),
  })
  .strict();
export type VisualizeConceptInput = z.infer<typeof visualizeConceptInputSchema>;

export const launchResearchInputSchema = z
  .object({
    question: z.string().trim().min(1).max(4000).optional(),
  })
  .strict();
export type LaunchResearchInput = z.infer<typeof launchResearchInputSchema>;

export const convertTargetSchema = z.enum(["DOCUMENT", "REQUIREMENTS", "ROADMAP"]);
export type ConvertTarget = z.infer<typeof convertTargetSchema>;

export const convertPreviewInputSchema = z
  .object({
    target: convertTargetSchema,
  })
  .strict();
export type ConvertPreviewInput = z.infer<typeof convertPreviewInputSchema>;

export const convertApplyInputSchema = z
  .object({
    target: convertTargetSchema,
    title: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type ConvertApplyInput = z.infer<typeof convertApplyInputSchema>;

/** One previewed section (deterministic assembly from concept fields). */
export const convertSectionSchema = z
  .object({
    heading: z.string().min(1).max(240),
    level: z.number().int().min(1).max(4).default(2),
    paragraphs: z.array(z.string().max(4000)).max(12),
  })
  .strict();
export type ConvertSection = z.infer<typeof convertSectionSchema>;

export const convertPreviewSchema = z
  .object({
    target: convertTargetSchema,
    title: z.string().min(1).max(300),
    sections: z.array(convertSectionSchema).max(16),
    /** REQUIREMENT candidates (one per capability), previewed before apply. */
    requirements: z
      .array(
        z
          .object({
            title: z.string().min(1).max(300),
            statement: z.string().min(1).max(4000),
          })
          .strict(),
      )
      .max(24),
    summary: z.string().max(2000),
  })
  .strict();
export type ConvertPreview = z.infer<typeof convertPreviewSchema>;

export const convertResultSchema = z
  .object({
    target: convertTargetSchema,
    artifactId: idSchema.nullable(),
    entityIds: z.array(idSchema).max(24),
    conceptId: idSchema,
    convertedAt: timestampSchema,
  })
  .strict();
export type ConvertResult = z.infer<typeof convertResultSchema>;
