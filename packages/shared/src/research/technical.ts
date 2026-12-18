import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const technicalWorkloadOriginSchema = z.enum(["CLAIM", "ASSUMPTION"]);
export type TechnicalWorkloadOrigin = z.infer<typeof technicalWorkloadOriginSchema>;

export const technicalWorkloadAssumptionSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    origin: technicalWorkloadOriginSchema,
    claimId: idSchema.nullable().default(null),
  })
  .strict();
export type TechnicalWorkloadAssumption = z.infer<typeof technicalWorkloadAssumptionSchema>;

export const technicalCriterionSchema = z
  .object({
    criterion: z.string().trim().min(1).max(300),
    assessment: z.string().trim().min(1).max(1000),
    operationalComplexity: z.string().trim().min(1).max(300),
    licensingNotes: z.string().trim().min(1).max(500),
    securityNotes: z.string().trim().min(1).max(500),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalCriterion = z.infer<typeof technicalCriterionSchema>;

export const technicalCostEstimateSchema = z
  .object({
    label: z.string().trim().min(1).max(300),
    amount: z.number().finite().min(0),
    currency: z.string().trim().min(1).max(10),
    basis: z.string().trim().min(1).max(500),
  })
  .strict();
export type TechnicalCostEstimate = z.infer<typeof technicalCostEstimateSchema>;

export const technicalOptionSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    summary: z.string().trim().min(1).max(2000),
    criteria: z.array(technicalCriterionSchema).max(20).default([]),
    costEstimates: z.array(technicalCostEstimateSchema).max(10).default([]),
  })
  .strict();
export type TechnicalOption = z.infer<typeof technicalOptionSchema>;

export const technicalUncertaintySchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    /** Server-forced true when no supporting claim exists. */
    requiresBenchmark: z.boolean().default(false),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalUncertainty = z.infer<typeof technicalUncertaintySchema>;

export const technicalBenchmarkSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    setup: z.string().trim().min(1).max(1000),
    measures: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalBenchmark = z.infer<typeof technicalBenchmarkSchema>;

export const technicalRecommendationSchema = z
  .object({
    optionName: z.string().trim().min(1).max(200),
    rationale: z.string().trim().min(1).max(2000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type TechnicalRecommendation = z.infer<typeof technicalRecommendationSchema>;

export const technicalReportSchema = z
  .object({
    workloadAssumptions: z.array(technicalWorkloadAssumptionSchema).max(20).default([]),
    options: z.array(technicalOptionSchema).max(10).default([]),
    uncertainties: z.array(technicalUncertaintySchema).max(20).default([]),
    benchmarks: z.array(technicalBenchmarkSchema).max(10).default([]),
    recommendation: technicalRecommendationSchema.nullable().default(null),
    generatedAt: timestampSchema,
  })
  .strict();
export type TechnicalReport = z.infer<typeof technicalReportSchema>;

export const generateTechnicalAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateTechnicalAnalysisRequestInput = z.infer<
  typeof generateTechnicalAnalysisRequestSchema
>;

/** Persisted technical analysis snapshot (3.5.13 `research_analyses` row). */
export const technicalAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("TECHNICAL"),
    runId: idSchema.nullable(),
    report: technicalReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type TechnicalAnalysisDto = z.infer<typeof technicalAnalysisDtoSchema>;
