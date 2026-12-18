import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const marketSizingFigureTypeSchema = z.enum([
  "PUBLISHED",
  "CALCULATED",
  "ASSUMPTION",
  "UNSUPPORTED",
]);
export type MarketSizingFigureType = z.infer<typeof marketSizingFigureTypeSchema>;

export const marketSizingTierSchema = z.enum(["TAM", "SAM", "SOM"]);
export type MarketSizingTier = z.infer<typeof marketSizingTierSchema>;

export const marketSizingInputSchema = z
  .object({
    label: z.string().trim().min(1).max(200),
    value: z.number().finite(),
    kind: z.enum(["CLAIM", "SOURCE", "ASSUMPTION"]),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
  })
  .strict();
export type MarketSizingInput = z.infer<typeof marketSizingInputSchema>;

export const marketSizingFigureSchema = z
  .object({
    tier: marketSizingTierSchema,
    label: z.string().trim().min(1).max(200),
    type: marketSizingFigureTypeSchema,
    amount: z.number().finite().nullable().default(null),
    currency: z.string().trim().min(1).max(8).nullable().default(null),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
    formula: z.string().trim().min(1).max(500).nullable().default(null),
    inputs: z.array(marketSizingInputSchema).max(10).default([]),
    note: z.string().trim().max(500).nullable().default(null),
  })
  .strict();
export type MarketSizingFigure = z.infer<typeof marketSizingFigureSchema>;

export const marketReportSectionItemSchema = z
  .object({
    statement: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type MarketReportSectionItem = z.infer<typeof marketReportSectionItemSchema>;

export const marketSegmentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(1000),
    claimIds: z.array(idSchema).max(10).default([]),
  })
  .strict();
export type MarketSegment = z.infer<typeof marketSegmentSchema>;

export const marketReportSchema = z
  .object({
    landscape: z.string().trim().min(1).max(4000),
    segments: z.array(marketSegmentSchema).max(20).default([]),
    geography: z.array(marketSegmentSchema).max(20).default([]),
    trends: z.array(marketReportSectionItemSchema).max(20).default([]),
    growthDrivers: z.array(marketReportSectionItemSchema).max(20).default([]),
    barriers: z.array(marketReportSectionItemSchema).max(20).default([]),
    regulatory: z.array(marketReportSectionItemSchema).max(20).default([]),
    opportunity: z.string().trim().min(1).max(4000),
    sizing: z
      .object({
        tam: marketSizingFigureSchema.nullable().default(null),
        sam: marketSizingFigureSchema.nullable().default(null),
        som: marketSizingFigureSchema.nullable().default(null),
      })
      .strict(),
  })
  .strict();
export type MarketReport = z.infer<typeof marketReportSchema>;

export const generateMarketAnalysisRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateMarketAnalysisRequestInput = z.infer<
  typeof generateMarketAnalysisRequestSchema
>;

/** Persisted market analysis snapshot (3.5.9 `research_analyses` row). */
export const marketAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("MARKET"),
    runId: idSchema.nullable(),
    report: marketReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type MarketAnalysisDto = z.infer<typeof marketAnalysisDtoSchema>;
