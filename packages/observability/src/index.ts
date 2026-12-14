import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import pino from "pino";
import { trace, type Span } from "@opentelemetry/api";
import type { ErrorCategory } from "@onesource/shared";

// Phase 1.12: structured logging (Pino), request IDs, error taxonomy, tracing boundary.
export const packageName = "@onesource/observability" as const;
export type PackageName = typeof packageName;

export interface RequestContext {
  requestId: string;
  method?: string;
  path?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(ctx: RequestContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(ctx, fn);
}

export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

export function newRequestId(): string {
  return randomUUID();
}

const REDACT_PATHS = [
  "apiKey",
  "password",
  "secret",
  "token",
  "authorization",
  "cookie",
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.secret",
  "*.apiKey",
  "*.api_key",
  "*.token",
  "*.authorization",
  "*.cookie",
];

export function createLogger(
  serviceName: string,
  level = "info",
  destination?: pino.DestinationStream,
) {
  return pino(
    {
      level,
      base: { service: serviceName },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: { paths: REDACT_PATHS, censor: "[Redacted]" },
      formatters: {
        level: (label) => ({ level: label }),
      },
    },
    destination,
  );
}

export type Logger = ReturnType<typeof createLogger>;

/** Logger bound to the current request id when one exists. */
export function getLogger(serviceName = "framelyt"): Logger {
  const base = createLogger(serviceName);
  const ctx = storage.getStore();
  return ctx ? base.child({ requestId: ctx.requestId }) : base;
}

// 1.12.2 Error taxonomy. Maps a thrown error to one category word.
export function classifyError(error: unknown): ErrorCategory {
  if (!error || typeof error !== "object") return "internal";
  const e = error as Record<string, unknown>;
  const name = typeof e.name === "string" ? e.name : "";
  const code = typeof e.code === "string" ? e.code : "";
  const status =
    typeof e.status === "number" ? e.status : typeof e.statusCode === "number" ? e.statusCode : 0;

  if (name === "ZodError") return "validation";
  if (code === "VALIDATION_ERROR") return "validation";
  if (status === 401 || code === "UNAUTHORIZED" || name === "UnauthorizedException")
    return "authentication";
  if (status === 403 || code === "FORBIDDEN") return "authorization";
  if (name === "PrismaClientKnownRequestError" || name === "PrismaClientInitializationError")
    return "database";
  if (name === "AiProviderError" || code.startsWith("AI_")) return "ai-provider";
  if (name === "JobTimeoutError" || code === "QUEUE_ERROR" || code === "JOB_TIMEOUT")
    return "queue";
  if (status === 400) return "validation";
  return "internal";
}

// 1.12.3 Tracing boundary. Uses OpenTelemetry API. No exporter is wired, so cost stays near zero.
const tracer = trace.getTracer("framelyt");

export async function withSpan<T>(name: string, fn: (span: Span) => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      span.recordException(error instanceof Error ? error : new Error(String(error)));
      throw error;
    } finally {
      span.end();
    }
  });
}

export function logError(
  logger: Logger,
  error: unknown,
  message: string,
  extra?: Record<string, unknown>,
): void {
  const category = classifyError(error);
  const errText = error instanceof Error ? error.message : String(error);
  logger.error({ category, ...extra }, `${message}: ${errText}`);
}
