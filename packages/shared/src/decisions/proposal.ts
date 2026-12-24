import { z } from "zod";
import { idSchema } from "../schemas.js";
import { changeOperationSchema, type ChangeRequestDto } from "./changes.js";

/**
 * Stage 3.11.15→3.11.16 AI Change Proposal Generation contracts
 * (blueprint §20). The model proposes operations; the SERVER
 * validates every target (same project), stamps expectedVersions
 * from live entity versions, flags protected (APPROVED) targets,
 * and only then persists onto the draft change request. Generated
 * operations are never applied here — application is 3.11.17.
 */

export const proposalOperationKinds = [
  "UPDATE",
  "SCOPE_REMOVE",
  "DEFER",
  "CANCEL",
  "CREATE_DECISION",
  "REVIEW_FLAG",
] as const;
export const proposalOperationKindSchema = z.enum(proposalOperationKinds);
export type ProposalOperationKind = z.infer<typeof proposalOperationKindSchema>;

export const generateOperationsInputSchema = z
  .object({
    goal: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
export type GenerateOperationsInput = z.infer<typeof generateOperationsInputSchema>;

/** Raw model output, pre-validation (server is the authority). */
export const aiProposalOutputSchema = z
  .object({
    operations: z
      .array(
        z
          .object({
            kind: z.string().trim().min(1).max(60),
            targetEntityId: idSchema.nullable().optional(),
            summary: z.string().trim().min(1).max(1000),
            payload: z.record(z.unknown()).optional(),
          })
          .strict(),
      )
      .max(50),
    rationale: z.string().trim().max(2000),
  })
  .strict();
export type AiProposalOutput = z.infer<typeof aiProposalOutputSchema>;

export const proposalResultSchema = z
  .object({
    // ChangeRequestDto is an interface (no runtime schema); the
    // server constructs it, clients read it structurally.
    changeRequest: z.record(z.unknown()) as unknown as z.ZodType<ChangeRequestDto>,
    operations: z.array(changeOperationSchema).max(50),
    droppedTargetIds: z.array(idSchema).max(100),
    protectedTargetIds: z.array(idSchema).max(100),
  })
  .strict();
export type ProposalResult = z.infer<typeof proposalResultSchema>;
