import { z } from "zod";
import { idSchema, timestampSchema } from "../schemas.js";
import { proposalOperationKindSchema } from "./proposal.js";

/**
 * Stage 3.11.17 Safe Application contracts (blueprint §21).
 *
 * A change spanning several domain services cannot fit one DB
 * transaction, so application runs as a durable workflow:
 * - one `change_applications` row per apply attempt (idempotency
 *   key dedupes replays),
 * - one `change_operation_results` row per operation, created
 *   BEFORE execution (checkpoint) with a UNIQUE(applicationId,
 *   operationIndex) — replays never re-apply an applied op,
 * - ordered sequential execution with per-op version revalidation
 *   (stale stamp ⇒ ABORTED_STALE, no partial writes),
 * - explicit PARTIALLY_APPLIED state: applied ops stay applied,
 *   failed ops stay visible and retryable. The CR itself stays in
 *   APPLYING until the application fully succeeds (→ APPLIED) or
 *   terminally fails (→ FAILED).
 */

export const changeApplicationStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "PARTIALLY_APPLIED",
  "FAILED",
  "ABORTED_STALE",
]);
export type ChangeApplicationStatus = z.infer<typeof changeApplicationStatusSchema>;

export const operationResultStatusSchema = z.enum([
  "PENDING",
  "APPLIED",
  "SKIPPED_FLAGGED",
  "FAILED",
  "STALE_ABORT",
]);
export type OperationResultStatus = z.infer<typeof operationResultStatusSchema>;

export const operationResultDtoSchema = z
  .object({
    id: idSchema,
    applicationId: idSchema,
    operationIndex: z.number().int().min(0),
    kind: proposalOperationKindSchema,
    targetEntityId: idSchema.nullable(),
    status: operationResultStatusSchema,
    expectedVersion: z.number().int().min(0).nullable(),
    appliedVersion: z.number().int().min(0).nullable(),
    detail: z.string().trim().max(2000).nullable(),
  })
  .strict();
export type OperationResultDto = z.infer<typeof operationResultDtoSchema>;

export const changeApplicationDtoSchema = z
  .object({
    id: idSchema,
    changeRequestId: idSchema,
    projectId: idSchema,
    status: changeApplicationStatusSchema,
    idempotencyKey: z.string().trim().min(1).max(200),
    checkpointIndex: z.number().int().min(0),
    totalOperations: z.number().int().min(0),
    error: z.string().trim().max(2000).nullable(),
    results: z.array(operationResultDtoSchema).max(100),
    createdBy: idSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
export type ChangeApplicationDto = z.infer<typeof changeApplicationDtoSchema>;

export const applyChangeInputSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(200),
  })
  .strict();
export type ApplyChangeInput = z.infer<typeof applyChangeInputSchema>;

export const approveChangeInputSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
  })
  .strict();
export type ApproveChangeInput = z.infer<typeof approveChangeInputSchema>;
