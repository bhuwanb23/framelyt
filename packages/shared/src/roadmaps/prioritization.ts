import { z } from "zod";
import { idSchema } from "../schemas.js";

/**
 * Stage 3.9.10 prioritization contracts (mirrors the 3.8 requirements
 * pattern): `score` is server-computed deterministically —
 * RICE = reach*impact*confidence/effort, ICE = impact*confidence*ease,
 * IMPACT_EFFORT = impact/effort, VALUE_RISK = max(value-risk,0)*10,
 * MOSCOW = classification score (MUST 900/SHOULD 600/COULD 300/WONT 100),
 * CUSTOM = customScore. Missing required inputs => no score, and the
 * explanation names what is missing (never an invented score).
 * confidence is 0..1; impact/ease/value/risk are 0..10 team scales.
 */
export const roadmapPrioritizationMethodSchema = z.enum([
  "RICE",
  "ICE",
  "MOSCOW",
  "IMPACT_EFFORT",
  "VALUE_RISK",
  "CUSTOM",
]);
export type RoadmapPrioritizationMethod = z.infer<typeof roadmapPrioritizationMethodSchema>;

export const roadmapMoscowLevelSchema = z.enum(["MUST", "SHOULD", "COULD", "WONT"]);
export type RoadmapMoscowLevel = z.infer<typeof roadmapMoscowLevelSchema>;

export const roadmapPrioritizationMeasuredSchema = z
  .object({
    reach: z.boolean().optional(),
    impact: z.boolean().optional(),
    confidence: z.boolean().optional(),
    effort: z.boolean().optional(),
    ease: z.boolean().optional(),
    value: z.boolean().optional(),
    risk: z.boolean().optional(),
  })
  .strict();

export const roadmapPrioritizationInputSchema = z
  .object({
    method: roadmapPrioritizationMethodSchema,
    reach: z.number().min(0).max(1_000_000).optional(),
    impact: z.number().min(0).max(10).optional(),
    confidence: z.number().min(0).max(1).optional(),
    effort: z.number().positive().max(100_000).optional(),
    ease: z.number().min(0).max(10).optional(),
    value: z.number().min(0).max(10).optional(),
    risk: z.number().min(0).max(10).optional(),
    moscowLevel: roadmapMoscowLevelSchema.optional(),
    customScore: z.number().min(0).max(1_000_000).optional(),
    /** Per-input measured (true) vs estimated (false/absent) flags. */
    measured: roadmapPrioritizationMeasuredSchema.optional(),
  })
  .strict();
export type RoadmapPrioritizationInput = z.infer<typeof roadmapPrioritizationInputSchema>;

/** Stored block: inputs + server-computed score/explanation when inputs are complete. */
export const roadmapPrioritizationSchema = roadmapPrioritizationInputSchema.extend({
  score: z.number().min(0).max(1_000_000).optional(),
  explanation: z.string().trim().max(2000).optional(),
});
export type RoadmapPrioritization = z.infer<typeof roadmapPrioritizationSchema>;

export const roadmapPrioritizePreviewInputSchema = roadmapPrioritizationInputSchema;
export type RoadmapPrioritizePreviewInput = z.infer<typeof roadmapPrioritizePreviewInputSchema>;

export const roadmapPrioritizationPreviewSchema = z
  .object({
    method: roadmapPrioritizationMethodSchema,
    score: z.number().min(0).max(1_000_000).nullable(),
    explanation: z.string(),
    missingInputs: z.array(z.string()),
  })
  .strict();
export type RoadmapPrioritizationPreview = z.infer<typeof roadmapPrioritizationPreviewSchema>;

export const roadmapRankingEntrySchema = z
  .object({
    itemId: idSchema,
    title: z.string(),
    rank: z.number().int().min(1),
    score: z.number().min(0).max(1_000_000).nullable(),
    method: roadmapPrioritizationMethodSchema.nullable(),
  })
  .strict();
export type RoadmapRankingEntry = z.infer<typeof roadmapRankingEntrySchema>;

export const roadmapRankingSchema = z
  .object({
    roadmapId: idSchema,
    items: z.array(roadmapRankingEntrySchema),
  })
  .strict();
export type RoadmapRanking = z.infer<typeof roadmapRankingSchema>;
