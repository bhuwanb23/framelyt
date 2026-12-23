import { z } from "zod";

/**
 * Stage 3.11.6 AI decision analysis contracts: explain a recorded
 * decision from its own rationale/evidence/history. The service
 * computes `rationaleRecorded` server-side from the record itself
 * and nulls the AI rationale summary when nothing was recorded, so
 * the "rationale was not recorded" case is explicit, never invented.
 */

export const explainDecisionInputSchema = z
  .object({
    question: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type ExplainDecisionInput = z.infer<typeof explainDecisionInputSchema>;

export const decisionAnalysisSchema = z
  .object({
    summary: z.string().trim().min(1).max(2000),
    rationaleSummary: z.string().trim().min(1).max(2000).nullable(),
    supportingEvidence: z.array(z.string().trim().min(1).max(300)).max(10),
    recordedAssumptions: z.array(z.string().trim().min(1).max(300)).max(10),
    unresolvedQuestions: z.array(z.string().trim().min(1).max(300)).max(10),
    affectedEntities: z.array(z.string().trim().min(1).max(300)).max(10),
    historicalContext: z.array(z.string().trim().min(1).max(300)).max(10),
    strategicAlignment: z.string().trim().min(1).max(1000).nullable(),
  })
  .strict();
export type DecisionAnalysis = z.infer<typeof decisionAnalysisSchema>;

export interface ExplainDecisionResult extends DecisionAnalysis {
  decisionId: string;
  decisionKey: string | null;
  /** Computed from the record, not from model output. */
  rationaleRecorded: boolean;
}
