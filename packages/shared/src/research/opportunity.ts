import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const opportunityScoreFrameworkSchema = z.enum(["RICE", "ICE", "CUSTOM"]);
export type OpportunityScoreFramework = z.infer<typeof opportunityScoreFrameworkSchema>;

export const opportunityScoreInputOriginSchema = z.enum(["AI_PROPOSED", "HUMAN_ENTERED"]);
export type OpportunityScoreInputOrigin = z.infer<typeof opportunityScoreInputOriginSchema>;

export const opportunityScoreInputSchema = z
  .object({
    key: z.string().trim().min(1).max(50),
    value: z.number().finite(),
    origin: opportunityScoreInputOriginSchema,
  })
  .strict();
export type OpportunityScoreInput = z.infer<typeof opportunityScoreInputSchema>;

export const opportunityScoreInputsSchema = z
  .object({
    framework: opportunityScoreFrameworkSchema,
    inputs: z.array(opportunityScoreInputSchema).max(8).default([]),
  })
  .strict();
export type OpportunityScoreInputs = z.infer<typeof opportunityScoreInputsSchema>;

export const opportunityAssumptionSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimId: idSchema.nullable().default(null),
  })
  .strict();
export type OpportunityAssumption = z.infer<typeof opportunityAssumptionSchema>;

export const opportunityExperimentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    hypothesis: z.string().trim().min(1).max(1000),
    metric: z.string().trim().min(1).max(200),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type OpportunityExperiment = z.infer<typeof opportunityExperimentSchema>;

export const opportunityEvidenceStrengthSchema = z
  .object({
    /** Server-computed 0–100 from linked claim statuses. */
    score: z.number().min(0).max(100),
    supportingClaims: z.number().int().min(0),
    contradictingClaims: z.number().int().min(0),
  })
  .strict();
export type OpportunityEvidenceStrength = z.infer<typeof opportunityEvidenceStrengthSchema>;

export const opportunitySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    problem: z.string().trim().min(1).max(1000),
    targetSegment: z.string().trim().min(1).max(300),
    claimIds: z.array(idSchema).max(20).default([]),
    alternatives: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
    solutionDirection: z.string().trim().min(1).max(1000),
    differentiationHypothesis: z.string().trim().min(1).max(1000),
    assumptions: z.array(opportunityAssumptionSchema).max(10).default([]),
    risks: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
    validationExperiments: z.array(opportunityExperimentSchema).max(10).default([]),
    feasibility: z
      .object({
        notes: z.array(z.string().trim().min(1).max(500)).max(10).default([]),
        claimIds: z.array(idSchema).max(10).default([]),
      })
      .strict(),
    evidenceStrength: opportunityEvidenceStrengthSchema,
    scoreInputs: opportunityScoreInputsSchema,
    /** Server-computed from scoreInputs; null when required inputs are missing. */
    score: z.number().finite().nullable().default(null),
  })
  .strict();
export type Opportunity = z.infer<typeof opportunitySchema>;

export const opportunityReportSchema = z
  .object({
    opportunities: z.array(opportunitySchema).max(20).default([]),
    /** Server-counted opportunities dropped by the evidence/gate validation. */
    droppedCount: z.number().int().min(0).default(0),
    generatedAt: timestampSchema,
  })
  .strict();
export type OpportunityReport = z.infer<typeof opportunityReportSchema>;

export const generateOpportunityAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
    framework: opportunityScoreFrameworkSchema.optional(),
    humanScores: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            inputs: z
              .array(
                z
                  .object({
                    key: z.string().trim().min(1).max(50),
                    value: z.number().finite(),
                  })
                  .strict(),
              )
              .max(8),
          })
          .strict(),
      )
      .max(20)
      .optional(),
  })
  .strict();
export type GenerateOpportunityAnalysisRequestInput = z.infer<
  typeof generateOpportunityAnalysisRequestSchema
>;

/** Persisted opportunity analysis snapshot (3.5.12 `research_analyses` row). */
export const opportunityAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("OPPORTUNITY"),
    runId: idSchema.nullable(),
    report: opportunityReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type OpportunityAnalysisDto = z.infer<typeof opportunityAnalysisDtoSchema>;
