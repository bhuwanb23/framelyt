import { z } from "zod";

/**
 * Stage 3.11.9 AI challenge engine contracts: critically evaluate a
 * recorded decision in one of five modes. Challenges must be
 * grounded in the recorded context (assumptions, evidence gaps,
 * unconsidered alternatives) and carry severity + mitigation.
 */

export const decisionChallengeModeSchema = z.enum([
  "CONSTRUCTIVE",
  "ADVERSARIAL",
  "TECHNICAL",
  "CUSTOMER_VALUE",
  "BUSINESS_RISK",
]);
export type DecisionChallengeMode = z.infer<typeof decisionChallengeModeSchema>;

export const challengeSeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type ChallengeSeverity = z.infer<typeof challengeSeveritySchema>;

export const challengeInputSchema = z
  .object({
    mode: decisionChallengeModeSchema.default("CONSTRUCTIVE"),
    focus: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type ChallengeDecisionInput = z.infer<typeof challengeInputSchema>;

export const decisionChallengeItemSchema = z
  .object({
    dimension: z.string().trim().min(1).max(200),
    severity: challengeSeveritySchema,
    challenge: z.string().trim().min(1).max(2000),
    evidenceBasis: z.string().trim().min(1).max(1000).nullable(),
    suggestedMitigation: z.string().trim().min(1).max(1000).nullable(),
  })
  .strict();
export type DecisionChallengeItem = z.infer<typeof decisionChallengeItemSchema>;

export const decisionChallengeSchema = z
  .object({
    summary: z.string().trim().min(1).max(2000),
    challenges: z.array(decisionChallengeItemSchema).max(10),
    strongestObjection: z.string().trim().min(1).max(2000).nullable(),
  })
  .strict();
export type DecisionChallenge = z.infer<typeof decisionChallengeSchema>;

export interface ChallengeDecisionResult extends DecisionChallenge {
  decisionId: string;
  decisionKey: string | null;
  mode: DecisionChallengeMode;
}
