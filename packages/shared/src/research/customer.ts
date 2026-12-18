import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const customerSentimentSchema = z.enum(["POSITIVE", "NEGATIVE", "MIXED", "NEUTRAL"]);
export type CustomerSentiment = z.infer<typeof customerSentimentSchema>;

export const customerQuoteSchema = z
  .object({
    claimId: idSchema,
    quote: z.string().trim().min(1).max(1000),
    sourceId: idSchema,
    participantName: z.string().trim().min(1).max(200).nullable().default(null),
  })
  .strict();
export type CustomerQuote = z.infer<typeof customerQuoteSchema>;

export const customerThemeSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    statement: z.string().trim().min(1).max(1000),
    sentiment: customerSentimentSchema,
    claimIds: z.array(idSchema).max(20).default([]),
    /** Server-recomputed distinct valid claim count; gateway values ignored. */
    supportingObservations: z.number().int().min(0).default(0),
    quotes: z.array(customerQuoteSchema).max(10).default([]),
  })
  .strict();
export type CustomerTheme = z.infer<typeof customerThemeSchema>;

export const customerSectionItemSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(20).default([]),
  })
  .strict();
export type CustomerSectionItem = z.infer<typeof customerSectionItemSchema>;

export const customerSegmentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    claimIds: z.array(idSchema).max(20).default([]),
    sentiment: customerSentimentSchema,
  })
  .strict();
export type CustomerSegment = z.infer<typeof customerSegmentSchema>;

export const customerGapSchema = z
  .object({
    area: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(20).default([]),
    /** Server-recomputed from valid claimIds. */
    observations: z.number().int().min(0).default(0),
  })
  .strict();
export type CustomerGap = z.infer<typeof customerGapSchema>;

export const customerReportSchema = z
  .object({
    /** Server-computed from the catalogued evidence; gateway values ignored. */
    sampleSize: z
      .object({
        sources: z.number().int().min(0),
        claims: z.number().int().min(0),
        participantsReported: z.number().int().min(0),
      })
      .strict(),
    themes: z.array(customerThemeSchema).max(20).default([]),
    painPoints: z.array(customerSectionItemSchema).max(20).default([]),
    jobsToBeDone: z.array(customerSectionItemSchema).max(20).default([]),
    segments: z.array(customerSegmentSchema).max(20).default([]),
    contradictions: z.array(customerSectionItemSchema).max(20).default([]),
    gaps: z.array(customerGapSchema).max(20).default([]),
    generalizationWarning: z.string().trim().min(1).max(1000).nullable().default(null),
    generatedAt: timestampSchema,
  })
  .strict();
export type CustomerReport = z.infer<typeof customerReportSchema>;

export const generateCustomerAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateCustomerAnalysisRequestInput = z.infer<
  typeof generateCustomerAnalysisRequestSchema
>;

/** Persisted customer analysis snapshot (3.5.11 `research_analyses` row). */
export const customerAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("CUSTOMER"),
    runId: idSchema.nullable(),
    report: customerReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type CustomerAnalysisDto = z.infer<typeof customerAnalysisDtoSchema>;
