import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { toolNameSchema } from "../agent.js";

export const researchVerificationStatusSchema = z.enum([
  "VERIFIED",
  "PARTIALLY_SUPPORTED",
  "CONFLICTING",
  "UNSUPPORTED",
  "REQUIRES_REVIEW",
]);
export type ResearchVerificationStatus = z.infer<typeof researchVerificationStatusSchema>;

export const verificationCheckKindSchema = z.enum([
  "CITATION_EXISTS",
  "QUOTE_MATCH",
  "NUMERIC_MATCH",
  "FRESHNESS",
  "CONTRADICTION",
]);
export type VerificationCheckKind = z.infer<typeof verificationCheckKindSchema>;

export const verificationCheckOutcomeSchema = z.enum(["PASS", "FAIL", "WARN"]);
export type VerificationCheckOutcome = z.infer<typeof verificationCheckOutcomeSchema>;

export const verificationCheckSchema = z
  .object({
    kind: verificationCheckKindSchema,
    outcome: verificationCheckOutcomeSchema,
    detail: z.string().trim().min(1).max(1000),
    claimId: idSchema.nullable().default(null),
    sourceId: idSchema.nullable().default(null),
  })
  .strict();
export type VerificationCheck = z.infer<typeof verificationCheckSchema>;

export const verificationSubjectTypeSchema = z.enum(["CLAIM", "FINDING"]);
export type VerificationSubjectType = z.infer<typeof verificationSubjectTypeSchema>;

export const verificationResultSchema = z
  .object({
    subjectType: verificationSubjectTypeSchema,
    subjectId: idSchema,
    status: researchVerificationStatusSchema,
    checks: z.array(verificationCheckSchema).max(50).default([]),
    summary: z.string().trim().min(1).max(1000),
  })
  .strict();
export type VerificationResult = z.infer<typeof verificationResultSchema>;

export const verificationReportSchema = z
  .object({
    scope: z
      .object({
        claimsChecked: z.number().int().min(0),
        findingsChecked: z.number().int().min(0),
      })
      .strict(),
    results: z.array(verificationResultSchema).max(500).default([]),
    counts: z
      .object({
        VERIFIED: z.number().int().min(0),
        PARTIALLY_SUPPORTED: z.number().int().min(0),
        CONFLICTING: z.number().int().min(0),
        UNSUPPORTED: z.number().int().min(0),
        REQUIRES_REVIEW: z.number().int().min(0),
      })
      .strict(),
    generatedAt: timestampSchema,
  })
  .strict();
export type VerificationReport = z.infer<typeof verificationReportSchema>;

export const generateVerificationRequestSchema = z
  .object({
    runId: idSchema.nullable().optional(),
  })
  .strict();
export type GenerateVerificationRequestInput = z.infer<typeof generateVerificationRequestSchema>;

/** Persisted verification snapshot (3.5.14 `research_analyses` row). */
export const verificationAnalysisDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    kind: z.literal("VERIFICATION"),
    runId: idSchema.nullable(),
    report: verificationReportSchema,
    createdBy: idSchema,
    createdAt: timestampSchema,
  })
  .strict();
export type VerificationAnalysisDto = z.infer<typeof verificationAnalysisDtoSchema>;
