import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const competitorCapabilityStatusSchema = z.enum(["VERIFIED", "UNVERIFIED", "NOT_MENTIONED"]);
export type CompetitorCapabilityStatus = z.infer<typeof competitorCapabilityStatusSchema>;

export const competitorEvidenceSchema = z
  .object({
    claimId: idSchema,
    quote: z.string().trim().min(1).max(1000),
    sourceId: idSchema,
    retrievedAt: timestampSchema,
  })
  .strict();
export type CompetitorEvidence = z.infer<typeof competitorEvidenceSchema>;

export const competitorCapabilitySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    status: competitorCapabilityStatusSchema,
    evidence: z.array(competitorEvidenceSchema).max(10).default([]),
  })
  .strict();
export type CompetitorCapability = z.infer<typeof competitorCapabilitySchema>;

export const competitorPricingSchema = z
  .object({
    label: z.string().trim().min(1).max(200),
    amount: z.number().finite().nullable().default(null),
    currency: z.string().trim().min(1).max(8).nullable().default(null),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
    retrievedAt: timestampSchema.nullable().default(null),
  })
  .strict();
export type CompetitorPricing = z.infer<typeof competitorPricingSchema>;

export const competitorProfileSchema = z
  .object({
    company: z.string().trim().min(1).max(200),
    product: z.string().trim().min(1).max(300).nullable().default(null),
    website: z.string().trim().min(1).max(500).nullable().default(null),
    targetAudience: z.string().trim().min(1).max(1000).nullable().default(null),
    positioning: z.string().trim().min(1).max(1000).nullable().default(null),
    capabilities: z.array(competitorCapabilitySchema).max(30).default([]),
    pricing: z.array(competitorPricingSchema).max(20).default([]),
    integrations: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    strengths: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    weaknesses: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    sourceIds: z.array(idSchema).max(20).default([]),
    lastVerifiedAt: timestampSchema.nullable().default(null),
  })
  .strict();
export type CompetitorProfile = z.infer<typeof competitorProfileSchema>;

export const competitorReportSchema = z
  .object({
    profiles: z.array(competitorProfileSchema).max(20).default([]),
    generatedAt: timestampSchema,
  })
  .strict();
export type CompetitorReport = z.infer<typeof competitorReportSchema>;

export const generateCompetitorAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCompetitorAnalysisRequestInput = z.infer<
  typeof generateCompetitorAnalysisRequestSchema
>;

/** Persisted competitor analysis snapshot (3.5.10 `research_analyses` row). */
export const competitorAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("COMPETITOR"),
    runId: idSchema.nullable(),
    report: competitorReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CompetitorAnalysisDto = z.infer<typeof competitorAnalysisDtoSchema>;

/** On-demand snapshot diff = lean product-update monitoring (3.5.10). */
export const competitorCompareSchema = z
  .object({
    fromId: idSchema,
    toId: idSchema,
    profilesAdded: z.array(z.string().min(1)).default([]),
    profilesRemoved: z.array(z.string().min(1)).default([]),
    capabilityChanges: z
      .array(
        z
          .object({
            company: z.string().min(1),
            capability: z.string().min(1),
            from: competitorCapabilityStatusSchema.nullable(),
            to: competitorCapabilityStatusSchema.nullable(),
          })
          .strict(),
      )
      .default([]),
    pricingChanges: z
      .array(
        z
          .object({
            company: z.string().min(1),
            label: z.string().min(1),
            fromAmount: z.number().finite().nullable(),
            toAmount: z.number().finite().nullable(),
            fromCurrency: z.string().nullable(),
            toCurrency: z.string().nullable(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
export type CompetitorCompare = z.infer<typeof competitorCompareSchema>;
