import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";
import { textDiffSchema } from "./changes.js";

// Phase 2.11: workflow and approval contracts.
// States: DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED -> APPLIED,
// plus REJECTED and CANCELLED. Self-approval can be restricted by workspace settings.

export const workflowStateSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "APPLIED",
  "CANCELLED",
]);
export type WorkflowState = z.infer<typeof workflowStateSchema>;

export const selfApprovalPolicySchema = z.enum(["allow", "restrict"]);
export type SelfApprovalPolicy = z.infer<typeof selfApprovalPolicySchema>;

export const approvalDtoSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  stagedChangeId: idSchema,
  targetArtifactId: idSchema,
  targetTitle: z.string(),
  proposedAction: z.string(),
  baseVersion: z.number().int().min(1),
  preview: z.string(),
  proposedContent: z.string(),
  beforeContent: z.string(),
  afterContent: z.string(),
  textDiff: textDiffSchema,
  state: workflowStateSchema,
  requesterId: idSchema,
  reviewerId: idSchema.nullable(),
  note: z.string().nullable(),
  approvalRequired: z.literal(true),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ApprovalDto = z.infer<typeof approvalDtoSchema>;

export const createApprovalSchema = z
  .object({
    artifactId: idSchema,
    baseVersion: z.number().int().min(1),
    proposedContent: z.string().max(262144),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type CreateApprovalInput = z.infer<typeof createApprovalSchema>;

export const approveApprovalSchema = z
  .object({
    expectedBaseVersion: z.number().int().min(1),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type ApproveApprovalInput = z.infer<typeof approveApprovalSchema>;

export const decisionNoteSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type DecisionNoteInput = z.infer<typeof decisionNoteSchema>;

export const emptyDecisionSchema = z.object({}).strict();
export type EmptyDecisionInput = z.infer<typeof emptyDecisionSchema>;

// 3.2.11: one audit-trail entry for an approval request's history timeline.
export const approvalHistoryEventSchema = z.object({
  id: idSchema,
  action: z.string(),
  actorId: idSchema.nullable(),
  at: timestampSchema,
  metadata: z.record(z.string(), z.unknown()).nullable(),
});
export type ApprovalHistoryEventDto = z.infer<typeof approvalHistoryEventSchema>;
