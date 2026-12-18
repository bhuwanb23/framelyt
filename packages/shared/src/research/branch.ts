import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { researchCapabilitySchema, researchSessionStatusSchema } from "./core.js";

/**
 * 3.5.20 lean research branches.
 *
 * A branch is a duplicate-backed clone of a session: copied title/question/
 * scope/limits and latest plan, independent runs, sources and findings.
 * There is deliberately NO merge in this stage (matching the 3.4.18
 * document-branch precedent); compare across branches via the existing
 * investigation comparison endpoints.
 */
export const createResearchBranchRequestSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});
export type CreateResearchBranchRequestInput = z.infer<typeof createResearchBranchRequestSchema>;

export const researchBranchSummarySchema = z.object({
  id: idSchema,
  parentSessionId: idSchema.nullable(),
  title: z.string().min(1),
  capability: researchCapabilitySchema,
  status: researchSessionStatusSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ResearchBranchSummary = z.infer<typeof researchBranchSummarySchema>;
