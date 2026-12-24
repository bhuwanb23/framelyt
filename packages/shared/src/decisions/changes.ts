import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";

/**
 * Stage 3.11.12 Change Request contracts (shapes frozen in 3.11.1,
 * Wave A; behavior implemented in Wave L). Change requests track
 * proposed modifications independently from the product entities
 * they target; detection/impact/application arrive in 3.11.13+.
 */

export const changeRequestStatusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "ANALYZING",
  "READY_FOR_REVIEW",
  "APPROVED",
  "REJECTED",
  "APPLYING",
  "APPLIED",
  "FAILED",
  "CANCELLED",
]);
export type ChangeRequestStatus = z.infer<typeof changeRequestStatusSchema>;

export const CHANGE_REQUEST_TRANSITIONS: Record<ChangeRequestStatus, ChangeRequestStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["ANALYZING", "CANCELLED"],
  ANALYZING: ["READY_FOR_REVIEW", "REJECTED", "CANCELLED"],
  READY_FOR_REVIEW: ["APPROVED", "REJECTED", "ANALYZING", "CANCELLED"],
  APPROVED: ["APPLYING", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  APPLYING: ["APPLIED", "FAILED"],
  APPLIED: [],
  FAILED: ["ANALYZING", "CANCELLED"],
  CANCELLED: [],
};

/** Human-stable identifier shape: CHG-014 (UUID remains primary). */
export const changeRequestKeySchema = z.string().regex(/^CHG-\d{1,6}$/);

/**
 * A single proposed modification. `kind` is classified in 3.11.13;
 * here it is a free-form verb owned by the proposing workflow.
 */
export const changeOperationSchema = z
  .object({
    id: idSchema.optional(),
    kind: z.string().trim().min(1).max(100),
    targetEntityId: idSchema.nullable().optional(),
    summary: z.string().trim().min(1).max(1000),
    payload: z.record(z.unknown()).optional(),
  })
  .strict();
export type ChangeOperation = z.infer<typeof changeOperationSchema>;

/** Impact assessment snapshot; populated by 3.11.14, shape frozen here. */
export const impactAssessmentSchema = z
  .object({
    summary: z.string().trim().max(4000),
    affectedEntityIds: z.array(idSchema).max(500),
    riskLevel: z.enum(["HIGH", "MEDIUM", "LOW"]).nullable().optional(),
    scheduleShiftWorkingDays: z.number().int().nullable().optional(),
    assessedAt: timestampSchema.optional(),
  })
  .strict();
export type ImpactAssessment = z.infer<typeof impactAssessmentSchema>;

export interface ChangeRequestDto {
  id: string;
  changeKey: string | null;
  projectId: string;
  workspaceId: string;
  title: string;
  description: string | null;
  reason: string;
  initiatingDecisionId: string | null;
  status: ChangeRequestStatus;
  requesterId: string;
  reviewerId: string | null;
  targetEntityIds: string[];
  operations: ChangeOperation[];
  impactAssessment: ImpactAssessment | null;
  /** Optimistic-concurrency base versions per target entity id. */
  expectedVersions: Record<string, number>;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const createChangeRequestInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(8000).optional(),
    reason: z.string().trim().min(1).max(4000),
    initiatingDecisionId: idSchema.nullable().optional(),
    reviewerId: idSchema.nullable().optional(),
    targetEntityIds: z.array(idSchema).max(200).optional(),
    operations: z.array(changeOperationSchema).max(100).optional(),
    expectedVersions: z.record(z.number().int().min(1)).optional(),
  })
  .strict();
export type CreateChangeRequestInput = z.infer<typeof createChangeRequestInputSchema>;

export const updateChangeRequestInputSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(8000).nullable().optional(),
    reason: z.string().trim().min(1).max(4000).optional(),
    initiatingDecisionId: idSchema.nullable().optional(),
    reviewerId: idSchema.nullable().optional(),
    targetEntityIds: z.array(idSchema).max(200).optional(),
    operations: z.array(changeOperationSchema).max(100).optional(),
    impactAssessment: impactAssessmentSchema.nullable().optional(),
    expectedVersions: z.record(z.number().int().min(1)).optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type UpdateChangeRequestInput = z.infer<typeof updateChangeRequestInputSchema>;

export const changeRequestListQuerySchema = z
  .object({
    status: changeRequestStatusSchema.optional(),
  })
  .strict();
export type ChangeRequestListQuery = z.infer<typeof changeRequestListQuerySchema>;

export const changeRequestTransitionInputSchema = z
  .object({
    action: changeRequestStatusSchema,
    expectedVersion: z.number().int().min(1),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type ChangeRequestTransitionInput = z.infer<typeof changeRequestTransitionInputSchema>;
