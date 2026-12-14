import { Worker } from "bullmq";
import Redis from "ioredis";
import { parseServerEnv } from "@onesource/config";
import { createLogger } from "@onesource/observability";
import { runWithRetry, type RetryPolicy } from "@onesource/shared";

// Phase 1.10: dedicated worker process. Same diagnostic handlers as the API.
// Redis is used when REDIS_URL is reachable. The worker stops clearly when it is not.

const logger = createLogger("framelyt-worker");

function policyFromEnv(env: ReturnType<typeof parseServerEnv>): RetryPolicy {
  return {
    maxAttempts: env.JOB_MAX_ATTEMPTS,
    backoffMs: env.JOB_BACKOFF_MS,
    timeoutMs: env.JOB_TIMEOUT_MS,
  };
}

async function handleJob(name: string, data: unknown, policy: RetryPolicy): Promise<unknown> {
  return runWithRetry<unknown>(async () => {
    if (name === "diagnostic.ping") {
      const message =
        typeof data === "object" && data !== null && "message" in data
          ? String((data as { message?: unknown }).message ?? "")
          : "";
      return { pong: true, message, at: new Date().toISOString() };
    }
    throw new Error("diagnostic.fail: controlled failure for retry proof");
  }, policy);
}

async function main(): Promise<void> {
  const env = parseServerEnv(process.env);
  const policy = policyFromEnv(env);
  const url = env.REDIS_URL;
  if (!url) {
    logger.warn(
      "REDIS_URL is not set. Worker is idle. Set REDIS_URL and restart to process queued jobs.",
    );
    return;
  }

  const connection = new Redis(url, { maxRetriesPerRequest: null });
  try {
    await connection.ping();
  } catch {
    logger.warn(
      "Redis is not reachable. Worker is idle. The API still runs jobs in-process in this mode.",
    );
    connection.disconnect();
    return;
  }

  const worker = new Worker(
    "framelyt-diagnostic",
    async (job) => handleJob(job.name, job.data, policy),
    { connection },
  );

  worker.on("completed", (job) => {
    logger.info({ jobId: job.id, type: job.name }, "job completed");
  });
  worker.on("failed", (job, error) => {
    logger.error(
      { jobId: job?.id, type: job?.name, attempts: job?.attemptsMade },
      `job failed: ${error.message}`,
    );
  });
  worker.on("error", (error) => {
    logger.error(`worker error: ${error.message}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`Received ${signal}. Shutting down gracefully.`);
    try {
      await worker.close();
    } catch {
      // ignore
    }
    try {
      connection.disconnect();
    } catch {
      // ignore
    }
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  logger.info("Worker ready. Listening for jobs on framelyt-diagnostic.");
}

void main();
