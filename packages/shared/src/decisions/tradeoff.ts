import { z } from "zod";
import {
  alternativeDimensionSchema,
  scoreSourceSchema,
  type AlternativeDimension,
} from "./core.js";

/**
 * Stage 3.11.7 trade-off comparison contracts. Scoring is a pure
 * deterministic function of the recorded criteria + weights:
 * identical inputs always produce identical outputs (reproducibility
 * gate). Score provenance (measured / user estimate / AI assumption)
 * is carried through per dimension — AI scores are never truth.
 */

export const ALTERNATIVE_DIMENSIONS: AlternativeDimension[] = [
  "CUSTOMER_VALUE",
  "STRATEGIC_ALIGNMENT",
  "IMPLEMENTATION_EFFORT",
  "DELIVERY_RISK",
  "COST",
  "DEPENDENCIES",
  "EVIDENCE_STRENGTH",
  "OPERATIONAL_COMPLEXITY",
  "REVERSIBILITY",
];

/** Dimensions where a lower raw score is better (effort-like). */
export const INVERTED_DIMENSIONS: ReadonlySet<AlternativeDimension> = new Set([
  "IMPLEMENTATION_EFFORT",
  "DELIVERY_RISK",
  "COST",
  "DEPENDENCIES",
  "OPERATIONAL_COMPLEXITY",
]);

export const compareAlternativesInputSchema = z
  .object({
    /** Per-dimension weights 0..10; omitted dimensions default to 1. */
    weights: z
      .record(z.number().min(0).max(10))
      .refine(
        (w) => Object.keys(w).every((k) => (ALTERNATIVE_DIMENSIONS as string[]).includes(k)),
        { message: "weights keys must be alternative dimensions" },
      )
      .optional(),
    /** Free-text sensitivity scenario label, echoed back with the result. */
    scenarioNote: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type CompareAlternativesInput = z.infer<typeof compareAlternativesInputSchema>;

export const dimensionScoreSchema = z
  .object({
    dimension: alternativeDimensionSchema,
    /** Raw recorded value 0..10, null when the dimension was not scored. */
    value: z.number().nullable(),
    /** Value on the higher-is-better scale (inverted for effort-like dims). */
    normalized: z.number().nullable(),
    weight: z.number(),
    /** weight × normalized (0 when not scored). */
    contribution: z.number(),
    source: scoreSourceSchema.nullable(),
  })
  .strict();
export type DimensionScore = z.infer<typeof dimensionScoreSchema>;

export const alternativeComparisonSchema = z
  .object({
    alternativeId: z.string(),
    title: z.string(),
    /** Σ(weight × normalized) over scored dimensions. */
    totalScore: z.number(),
    /** totalScore / Σ(weights of scored dimensions), 0..10 scale. */
    weightedScore: z.number(),
    /** Σ(normalized) over scored dimensions. */
    rawTotal: z.number(),
    scoredDimensions: z.number().int().min(0).max(9),
    sourceCounts: z.object({
      MEASURED: z.number().int().min(0),
      USER_ESTIMATE: z.number().int().min(0),
      AI_ASSUMPTION: z.number().int().min(0),
      UNSPECIFIED: z.number().int().min(0),
    }),
    dimensionScores: z.array(dimensionScoreSchema),
  })
  .strict();
export type AlternativeComparison = z.infer<typeof alternativeComparisonSchema>;

export const compareAlternativesOutputSchema = z
  .object({
    decisionId: z.string(),
    decisionKey: z.string().nullable(),
    appliedWeights: z.record(z.number()),
    scenarioNote: z.string().nullable(),
    alternatives: z.array(alternativeComparisonSchema),
    /** Alternative ids ranked by weightedScore desc (id asc tie-break). */
    ranking: z.array(z.string()),
    recommendedAlternativeId: z.string().nullable(),
    recommendationDraft: z.string().max(4000),
    hasAiAssumptionScores: z.boolean(),
  })
  .strict();
export type CompareAlternativesOutput = z.infer<typeof compareAlternativesOutputSchema>;
