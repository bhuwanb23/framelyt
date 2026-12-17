import { z } from "zod";
import { idSchema, timestampSchema } from "./schemas.js";

// Phase 1.10 job contracts. One definition. API and worker both use it.
export const jobStatusSchema = z.enum(["queued", "active", "completed", "failed"]);
export type JobStatus = z.infer<typeof jobStatusSchema>;

export const jobRecordSchema = z.object({
  id: idSchema,
  type: z.string().min(1),
  status: jobStatusSchema,
  payload: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.string().nullable(),
  attemptsMade: z.number().int().min(0),
  createdAt: timestampSchema,
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
  idempotencyKey: z.string().optional(),
});
export type JobRecord = z.infer<typeof jobRecordSchema>;

export const diagnosticPingInputSchema = z.object({
  message: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});
export type DiagnosticPingInput = z.infer<typeof diagnosticPingInputSchema>;

export const diagnosticFailInputSchema = z.object({
  message: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});
export type DiagnosticFailInput = z.infer<typeof diagnosticFailInputSchema>;

export const retryPolicySchema = z.object({
  maxAttempts: z.number().int().min(1).max(10).default(3),
  backoffMs: z.number().int().min(0).default(200),
  timeoutMs: z.number().int().min(1).default(30000),
});
export type RetryPolicy = z.infer<typeof retryPolicySchema>;

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  backoffMs: 200,
  timeoutMs: 30000,
};

export class JobTimeoutError extends Error {
  readonly code = "JOB_TIMEOUT";
  constructor(timeoutMs: number) {
    super(`Job timed out after ${timeoutMs} ms`);
    this.name = "JobTimeoutError";
  }
}

/**
 * Runs fn with retries and exponential backoff.
 * This is the one retry rule for jobs and AI calls. Tests can call it directly.
 */
export async function runWithRetry<T>(
  fn: (attempt: number, signal: AbortSignal) => Promise<T>,
  policy: RetryPolicy & {
    /** 3.2.14: return false to stop retrying (e.g. non-retryable 4xx). */
    shouldRetry?: (error: unknown, attempt: number) => boolean;
  } = DEFAULT_RETRY_POLICY,
  onAttempt?: (attempt: number, error: unknown) => void,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt++) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new JobTimeoutError(policy.timeoutMs));
        }, policy.timeoutMs);
      });
      return await Promise.race([fn(attempt, controller.signal), timeout]);
    } catch (error) {
      lastError = error;
      onAttempt?.(attempt, error);
      if (attempt >= policy.maxAttempts) break;
      if (policy.shouldRetry && !policy.shouldRetry(error, attempt)) break;
      const waitMs = policy.backoffMs * 2 ** (attempt - 1);
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  throw lastError;
}
