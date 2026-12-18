import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

import { researchLimitsSchema } from "./core.js";

/**
 * Spec safety caps for one run (§11). Effective limits are the session
 * limits clamped to these caps by the runtime service.
 */
export const researchRuntimeLimitsSchema = z
  .object({
    maxSteps: z.number().int().min(1).max(200).default(30),
    maxSources: z.number().int().min(1).max(50).default(50),
    maxDurationMs: z.number().int().min(1000).max(900_000).default(900_000),
    maxConcurrentFetches: z.number().int().min(1).max(5).default(5),
    maxRefinementRounds: z.number().int().min(0).max(10).default(3),
  })
  .strict();
export type ResearchRuntimeLimits = z.infer<typeof researchRuntimeLimitsSchema>;

export const researchRunStepKindSchema = z.enum([
  "SEARCH",
  "FETCH",
  "EXTRACT",
  "COVERAGE",
  "REFINE",
  "VERIFY",
  "SYNTHESIZE",
]);
export type ResearchRunStepKind = z.infer<typeof researchRunStepKindSchema>;

export const researchRunStepStatusSchema = z.enum(["RUNNING", "COMPLETED", "FAILED", "SKIPPED"]);
export type ResearchRunStepStatus = z.infer<typeof researchRunStepStatusSchema>;

/** One durable runtime checkpoint. `detail` is kind-specific and ids-only. */
export const researchRunStepSchema = z.object({
  id: idSchema,
  runId: idSchema,
  seq: z.number().int().min(1),
  kind: researchRunStepKindSchema,
  status: researchRunStepStatusSchema,
  detail: z.record(z.string(), z.unknown()).default({}),
  createdAt: timestampSchema,
});
export type ResearchRunStep = z.infer<typeof researchRunStepSchema>;

/** 3.5.8 REFINE step model output: follow-up search queries only. */
export const researchRefinementSchema = z
  .object({
    queries: z.array(z.string().trim().min(1).max(300)).min(1).max(5),
  })
  .strict();
export type ResearchRefinement = z.infer<typeof researchRefinementSchema>;

/**
 * 3.5.8 SYNTHESIZE step model output. Findings may only cite claim ids
 * that exist in the session; ungrounded citations are dropped.
 */
export const researchSynthesisSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200).optional(),
            statement: z.string().trim().min(1).max(2000),
            claimIds: z.array(idSchema).min(1).max(10),
            confidence: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export type ResearchSynthesis = z.infer<typeof researchSynthesisSchema>;

/** Deterministic coverage evaluation result (3.5.8 COVERAGE step). */
export const researchCoverageCriterionResultSchema = z.object({
  criterion: z.string().min(1),
  met: z.boolean(),
  required: z.number().int().min(0),
  evidenceCount: z.number().int().min(0),
});
export type ResearchCoverageCriterionResult = z.infer<typeof researchCoverageCriterionResultSchema>;

export const researchCoverageSummarySchema = z.object({
  criteria: z.array(researchCoverageCriterionResultSchema),
  queriesTotal: z.number().int().min(0),
  queriesDone: z.number().int().min(0),
  sourcesAcquired: z.number().int().min(0),
  claimsExtracted: z.number().int().min(0),
  satisfied: z.boolean(),
});
export type ResearchCoverageSummary = z.infer<typeof researchCoverageSummarySchema>;
