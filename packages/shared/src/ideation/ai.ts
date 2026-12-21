import { z } from "zod";
import { conceptEvidenceRefSchema } from "./core.js";

/**
 * Stage 3.7 structured AI outputs (3.7.4–3.7.13). Every surface follows the
 * inherited pattern: exact shape block in the prompt, bounded repair rounds,
 * preview → approve → apply. AI text is a candidate; persistence is explicit.
 */

/** 3.7.4 clarify preview: questions the user answers (or edits) before saving to the idea. */
export const clarifyOutputSchema = z
  .object({
    questions: z.array(z.string().trim().min(1).max(480)).min(1).max(8),
    assumptions: z.array(z.string().trim().min(1).max(480)).max(8),
    restatedProblem: z.string().trim().max(2000).default(""),
  })
  .strict();
export type ClarifyOutput = z.infer<typeof clarifyOutputSchema>;

/** 3.7.5 explore preview: expansion directions grounded in retrieved context. */
export const exploreOutputSchema = z
  .object({
    directions: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            summary: z.string().trim().min(1).max(2000),
            rationale: z.string().trim().max(2000).default(""),
          })
          .strict(),
      )
      .min(1)
      .max(8),
    questions: z.array(z.string().trim().min(1).max(480)).max(8),
    assumptions: z.array(z.string().trim().min(1).max(480)).max(10),
  })
  .strict();
export type ExploreOutput = z.infer<typeof exploreOutputSchema>;

/** 3.7.6 brainstorm preview: N distinct candidate concepts (deduped server-side). */
export const brainstormOutputSchema = z
  .object({
    concepts: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            problem: z.string().trim().min(1).max(4000),
            targetUsers: z.string().trim().max(2000).default(""),
            solution: z.string().trim().min(1).max(6000),
            valueProposition: z.string().trim().max(2000).default(""),
            capabilities: z.array(z.string().trim().min(1).max(240)).max(12).default([]),
            differentiation: z.string().trim().max(2000).default(""),
            risks: z.array(z.string().trim().min(1).max(480)).max(8).default([]),
            openQuestions: z.array(z.string().trim().min(1).max(480)).max(8).default([]),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type BrainstormOutput = z.infer<typeof brainstormOutputSchema>;

/** 3.7.9 challenge preview: critique findings (merged with deterministic checks server-side). */
export const challengeOutputSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(240),
            detail: z.string().trim().min(1).max(2000),
            severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
          })
          .strict(),
      )
      .max(12),
    summary: z.string().trim().max(4000).default(""),
  })
  .strict();
export type ChallengeOutput = z.infer<typeof challengeOutputSchema>;

/** 3.7.10 comparison preview: one score row per concept per criterion, with cited rationale. */
export const compareOutputSchema = z
  .object({
    rows: z
      .array(
        z
          .object({
            conceptId: z.string().trim().min(1),
            scores: z
              .array(
                z
                  .object({
                    criterion: z.string().trim().min(1).max(120),
                    aiScore: z.number().min(0).max(10),
                    rationale: z.string().trim().max(2000).default(""),
                  })
                  .strict(),
              )
              .min(1)
              .max(12),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type CompareOutput = z.infer<typeof compareOutputSchema>;

/** 3.7.12 assumption extraction preview (from a concept or idea text). */
export const assumptionsOutputSchema = z
  .object({
    assumptions: z
      .array(
        z
          .object({
            statement: z.string().trim().min(1).max(1000),
            category: z.string().trim().max(120).default(""),
          })
          .strict(),
      )
      .max(10),
  })
  .strict();
export type AssumptionsOutput = z.infer<typeof assumptionsOutputSchema>;

/** 3.7.13 validation plan preview: experiments per hypothesis. */
export const validationPlanOutputSchema = z
  .object({
    experiments: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(240),
            method: z.string().trim().min(1).max(4000),
            successMetric: z.string().trim().min(1).max(1000),
            effort: z.string().trim().max(480).default(""),
            risk: z.string().trim().max(1000).default(""),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type ValidationPlanOutput = z.infer<typeof validationPlanOutputSchema>;

/** 3.7.5 explore preview request: optional steering focus. */
export const explorePreviewInputSchema = z
  .object({
    focus: z.string().trim().max(480).optional(),
  })
  .strict();
export type ExplorePreviewInput = z.infer<typeof explorePreviewInputSchema>;

/** 3.7.6 brainstorm preview request: optional steering focus + alternatives count (1–6). */
export const brainstormPreviewInputSchema = z
  .object({
    focus: z.string().trim().max(480).optional(),
    count: z.number().int().min(1).max(6).default(3),
  })
  .strict();
export type BrainstormPreviewInput = z.infer<typeof brainstormPreviewInputSchema>;

/** 3.7.10 comparison request: 2–6 concepts vs shared criteria (defaults applied server-side). */
export const compareInputSchema = z
  .object({
    conceptIds: z.array(z.string().trim().min(1)).min(2).max(6),
    criteria: z.array(z.string().trim().min(1).max(120)).min(1).max(12).optional(),
  })
  .strict();
export type CompareInput = z.infer<typeof compareInputSchema>;

/** Default comparison criteria (3.7.10) when the user does not supply their own. */
export const DEFAULT_COMPARISON_CRITERIA = [
  "Problem clarity",
  "User value",
  "Feasibility",
  "Differentiation",
  "Evidence strength",
] as const;

/** 3.7.11 evidence-aware ranking input weights (server-computed order; inputs shown transparently). */
export const priorityInputSchema = z
  .object({
    conceptId: z.string().trim().min(1),
    title: z.string().min(1).max(200),
    meanScore: z.number().min(0).max(10).nullable(),
    openRisks: z.number().int().min(0),
    openQuestions: z.number().int().min(0),
    evidenceCount: z.number().int().min(0),
    validatedHypotheses: z.number().int().min(0),
    openHypotheses: z.number().int().min(0),
    completedExperiments: z.number().int().min(0),
  })
  .strict();
export type PriorityInput = z.infer<typeof priorityInputSchema>;

export const priorityRankingSchema = z
  .object({
    conceptId: z.string().trim().min(1),
    title: z.string().min(1).max(200),
    /** 0–100 composite; deterministic formula below, never model-authored. */
    priority: z.number().min(0).max(100),
    drivers: z.array(z.string().trim().min(1).max(240)).max(8),
  })
  .strict();
export type PriorityRanking = z.infer<typeof priorityRankingSchema>;

/**
 * Deterministic evidence-aware priority (3.7.11), mirroring the research
 * opportunity engine: transparent inputs in, transparent drivers out.
 * 45% evaluation mean, 20% evidence, 20% validation progress, 15% completeness.
 */
export function rankConcepts(inputs: PriorityInput[]): PriorityRanking[] {
  const ranked = inputs.map((input) => {
    const meanPart = input.meanScore === null ? 0 : (input.meanScore / 10) * 45;
    const evidencePart = Math.min(input.evidenceCount / 5, 1) * 20;
    const validationTotal =
      input.validatedHypotheses + input.openHypotheses + input.completedExperiments;
    const validationPart =
      validationTotal === 0
        ? 0
        : ((input.validatedHypotheses + input.completedExperiments) / validationTotal) * 20;
    const completenessPart = Math.max(0, 1 - (input.openRisks + input.openQuestions) / 12) * 15;
    const drivers: string[] = [];
    if (input.meanScore !== null) drivers.push(`Evaluation mean ${input.meanScore.toFixed(1)}/10`);
    if (input.evidenceCount > 0) drivers.push(`${input.evidenceCount} evidence link(s)`);
    if (input.completedExperiments > 0)
      drivers.push(`${input.completedExperiments} completed experiment(s)`);
    if (input.validatedHypotheses > 0)
      drivers.push(`${input.validatedHypotheses} validated hypothesis(es)`);
    if (drivers.length === 0) drivers.push("No scored evidence yet — evaluate or validate to rank");
    return {
      conceptId: input.conceptId,
      title: input.title,
      priority: Math.round(meanPart + evidencePart + validationPart + completenessPart),
      drivers,
    };
  });
  return ranked.sort((a, b) => b.priority - a.priority);
}

export { conceptEvidenceRefSchema };
