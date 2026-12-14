import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 2.7: staged change contracts.
// An agent proposes. A person approves. Stale bases never apply.

export const stagedChangeStateSchema = z.enum(["PENDING", "APPLIED", "REJECTED", "CANCELLED"]);
export type StagedChangeState = z.infer<typeof stagedChangeStateSchema>;

export const stagedChangeKindSchema = z.enum(["EDIT_ARTIFACT"]);
export type StagedChangeKind = z.infer<typeof stagedChangeKindSchema>;

export const stagedChangeDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  artifactId: idSchema,
  kind: stagedChangeKindSchema,
  state: stagedChangeStateSchema,
  baseVersion: z.number().int().min(1),
  preview: z.string(),
  proposedContent: z.string(),
  approvalRequired: z.literal(true),
  proposedBy: idSchema,
  decidedBy: idSchema.nullable(),
  decidedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type StagedChangeDto = z.infer<typeof stagedChangeDtoSchema>;

export const approveStagedChangeSchema = z
  .object({
    expectedBaseVersion: z.number().int().min(1),
  })
  .strict();
export type ApproveStagedChangeInput = z.infer<typeof approveStagedChangeSchema>;
