import { Injectable, NotFoundException, type OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";
import Redis from "ioredis";
import { runWithRetry, type JobRecord, type RetryPolicy } from "@onesource/shared";
import { getLogger, withSpan } from "@onesource/observability";

export const QUEUE_NAME = "framelyt-diagnostic";

interface StoredJob {
  record: JobRecord;
  ownerId: string;
}

let redisProbe: Redis | undefined;
let redisStatusCache: { at: number; status: "ok" | "down" | "not-configured" } | undefined;

/** Redis state for health checks. Short cache, short timeout. No URL is ever shown. */
export async function getRedisStatus(): Promise<"ok" | "down" | "not-configured"> {
  const url = process.env.REDIS_URL;
  if (!url) return "not-configured";
  const now = Date.now();
  if (redisStatusCache && now - redisStatusCache.at < 5000) return redisStatusCache.status;
  try {
    redisProbe ??= new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    });
    await redisProbe.ping();
    redisStatusCache = { at: now, status: "ok" };
    return "ok";
  } catch {
    redisStatusCache = { at: now, status: "down" };
    try {
      redisProbe?.disconnect();
    } catch {
      // ignore
    }
    redisProbe = undefined;
    return "down";
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function toDto(job: StoredJob): JobRecord {
  return { ...job.record };
}

@Injectable()
export class JobsService implements OnModuleDestroy {
  private readonly jobs = new Map<string, StoredJob>();
  private readonly byIdempotency = new Map<string, string>();
  private queue: Queue | undefined;
  private queueChecked = false;
  private readonly policy: RetryPolicy;

  constructor() {
    this.policy = {
      maxAttempts: Number(process.env.JOB_MAX_ATTEMPTS ?? 3),
      backoffMs: Number(process.env.JOB_BACKOFF_MS ?? 200),
      timeoutMs: Number(process.env.JOB_TIMEOUT_MS ?? 30000),
    };
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.queue?.close();
    } catch {
      // ignore
    }
    try {
      redisProbe?.disconnect();
    } catch {
      // ignore
    }
  }

  private async bullQueue(): Promise<Queue | undefined> {
    if (this.queueChecked) return this.queue;
    this.queueChecked = true;
    const status = await getRedisStatus();
    if (status !== "ok") {
      getLogger("framelyt-api").warn(
        "Redis not reachable. Jobs run in-process with the same contracts.",
      );
      return undefined;
    }
    const url = process.env.REDIS_URL as string;
    const connection = new Redis(url, { maxRetriesPerRequest: null });
    this.queue = new Queue(QUEUE_NAME, { connection });
    return this.queue;
  }

  private async runDiagnostic(type: string, payload: unknown): Promise<unknown> {
    if (type === "diagnostic.ping") {
      const message =
        typeof payload === "object" && payload !== null && "message" in payload
          ? String((payload as { message?: unknown }).message ?? "")
          : "";
      return { pong: true, message, at: nowIso() };
    }
    throw new Error("diagnostic.fail: controlled failure for retry proof");
  }

  private async execute(stored: StoredJob): Promise<void> {
    stored.record.status = "active";
    stored.record.startedAt = nowIso();
    try {
      const result = await runWithRetry(
        async () => this.runDiagnostic(stored.record.type, stored.record.payload),
        this.policy,
        (attempt) => {
          stored.record.attemptsMade = attempt;
        },
      );
      stored.record.attemptsMade =
        this.policy.maxAttempts > 0 ? Math.max(1, stored.record.attemptsMade) : 0;
      stored.record.status = "completed";
      stored.record.result = result;
      stored.record.error = null;
      stored.record.completedAt = nowIso();
    } catch (error) {
      stored.record.status = "failed";
      stored.record.error = error instanceof Error ? error.message : String(error);
      stored.record.completedAt = nowIso();
    }
  }

  async submit(
    ownerId: string,
    type: string,
    payload: unknown,
    idempotencyKey?: string,
  ): Promise<JobRecord> {
    return withSpan("jobs.submit", async () => {
      if (idempotencyKey) {
        const existingId = this.byIdempotency.get(`${ownerId}:${idempotencyKey}`);
        const existing = existingId ? this.jobs.get(existingId) : undefined;
        if (existing && existing.ownerId === ownerId) return toDto(existing);
      }

      const record: JobRecord = {
        id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        type,
        status: "queued",
        payload,
        error: null,
        attemptsMade: 0,
        createdAt: nowIso(),
        startedAt: null,
        completedAt: null,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      };
      const stored: StoredJob = { record, ownerId };
      this.jobs.set(record.id, stored);
      if (idempotencyKey) this.byIdempotency.set(`${ownerId}:${idempotencyKey}`, record.id);

      const queue = await this.bullQueue().catch(() => undefined);
      if (queue) {
        try {
          await queue.add(type, payload as object, {
            jobId: record.id,
            attempts: this.policy.maxAttempts,
            backoff: { type: "exponential", delay: this.policy.backoffMs },
            removeOnComplete: false,
            removeOnFail: false,
          });
          // Same-process fallback also runs, so the API can report a result when no worker is running.
          void this.execute(stored);
        } catch {
          void this.execute(stored);
        }
      } else {
        void this.execute(stored);
      }
      return toDto(stored);
    });
  }

  private owned(ownerId: string, id: string): StoredJob {
    const job = this.jobs.get(id);
    if (!job || job.ownerId !== ownerId) {
      throw new NotFoundException("Job not found");
    }
    return job;
  }

  async getForUser(ownerId: string, id: string): Promise<JobRecord> {
    return toDto(this.owned(ownerId, id));
  }

  async listForUser(ownerId: string): Promise<JobRecord[]> {
    return [...this.jobs.values()]
      .filter((job) => job.ownerId === ownerId)
      .sort((a, b) => a.record.createdAt.localeCompare(b.record.createdAt))
      .map(toDto);
  }
}
