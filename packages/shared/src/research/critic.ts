import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const criticChallengeKindSchema = z.enum([
  "UNSUPPORTED_ASSUMPTION",
  "CONTRADICTORY_EVIDENCE",
  "ALTERNATIVE_EXPLANATION",
  "WEAK_MARKET_GAP",
  "SELECTION_BIAS",
  "MISSING_COMPETITOR",
  "RANKING_CHALLENGE",
  "OVERGENERALIZATION",
]);
export type CriticChallengeKind = z.infer<typeof criticChallengeKindSchema>;

export const criticTargetTypeSchema = z.enum([
  "FINDING",
  "CLAIM",
  "OPPORTUNITY",
  "MARKET_ANALYSIS",
  "COMPETITOR_ANALYSIS",
  "SESSION",
]);
export type CriticTargetType = z.infer<typeof criticTargetTypeSchema>;

export const criticSeveritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);
export type CriticSeverity = z.infer<typeof criticSeveritySchema>;

export const criticChallengeSchema = z
  .object({
    kind: criticChallengeKindSchema,
    targetType: criticTargetTypeSchema,
    targetId: idSchema.nullable().default(null),
    statement: z.string().trim().min(1).max(1500),
    evidenceClaimIds: z.array(idSchema).max(20).default([]),
    severity: criticSeveritySchema,
    recommendedExperiment: z.string().trim().min(1).max(1000).nullable().default(null),
  })
  .strict();
export type CriticChallenge = z.infer<typeof criticChallengeSchema>;

export const criticReportSchema = z
  .object({
    coverage: z
      .object({
        claimsExamined: z.number().int().min(0),
        findingsExamined: z.number().int().min(0),
        analysesExamined: z.number().int().min(0),
        /** Share (0-1) of examined claims that are UNVERIFIED or OUTDATED. */
        unsupportedShare: z.number().min(0).max(1),
        smallSample: z.boolean(),
      })
      .strict(),
    challenges: z.array(criticChallengeSchema).max(100).default([]),
    /** Explicit reading of the result; never an approval stamp. */
    summary: z.string().trim().min(1).max(1000),
    generatedAt: timestampSchema,
  })
  .strict();
export type CriticReport = z.infer<typeof criticReportSchema>;

export const generateCriticRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCriticRequestInput = z.infer<typeof generateCriticRequestSchema>;

/** Persisted critic snapshot (3.5.15 `research_analyses` row). */
export const criticAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("CRITIC"),
    runId: idSchema.nullable(),
    report: criticReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CriticAnalysisDto = z.infer<typeof criticAnalysisDtoSchema>;
