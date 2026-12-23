import { z } from "zod";
import { idSchema } from "../schemas.js";
import {
  decisionCaptureClassificationSchema,
  decisionCaptureSourceSchema,
  type DecisionDto,
} from "./core.js";

/**
 * Stage 3.11.4 capture contracts: extract candidate decisions from
 * source text, classify them, and confirm selected candidates into
 * decision drafts. Recommendations/assumptions/unresolved items are
 * NEVER auto-confirmed — confirm skips them with reasons.
 */

export const extractedDecisionCandidateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    question: z.string().trim().min(1).max(4000),
    choice: z.string().trim().min(1).max(4000),
    rationale: z.string().trim().max(4000).optional(),
    classification: decisionCaptureClassificationSchema,
    confidence: z.number().min(0).max(1).optional(),
    alternativeTitles: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    evidenceTitles: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    /** Ids drawn only from the existing-entity context supplied with the request. */
    relatedEntityIds: z.array(idSchema).max(20).optional(),
  })
  .strict();
export type ExtractedDecisionCandidate = z.infer<typeof extractedDecisionCandidateSchema>;

export const extractDecisionsInputSchema = z
  .object({
    source: decisionCaptureSourceSchema,
    sourceText: z.string().trim().min(1).max(20000),
    sourceRef: z.string().trim().max(500).optional(),
  })
  .strict();
export type ExtractDecisionsInput = z.infer<typeof extractDecisionsInputSchema>;

export const extractDecisionsOutputSchema = z
  .object({
    candidates: z.array(extractedDecisionCandidateSchema).max(10),
  })
  .strict();
export type ExtractDecisionsOutput = z.infer<typeof extractDecisionsOutputSchema>;

export const confirmDecisionCaptureInputSchema = z
  .object({
    source: decisionCaptureSourceSchema,
    sourceRef: z.string().trim().max(500).optional(),
    candidates: z.array(extractedDecisionCandidateSchema).min(1).max(10),
  })
  .strict();
export type ConfirmDecisionCaptureInput = z.infer<typeof confirmDecisionCaptureInputSchema>;

export interface ConfirmDecisionCaptureResult {
  created: DecisionDto[];
  skipped: Array<{
    title: string;
    classification: string;
    reason: string;
  }>;
}
