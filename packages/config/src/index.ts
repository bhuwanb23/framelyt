import { z } from "zod";

// Phase 1.11: one server env schema. Missing required values fail at startup with plain messages.
export const environmentNameSchema = z.enum(["development", "test", "staging", "production"]);
export type EnvironmentName = z.infer<typeof environmentNameSchema>;

const boolFromString = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined) return fallback;
      return value.toLowerCase() === "true" || value === "1";
    });

export const serverEnvSchema = z.object({
  NODE_ENV: environmentNameSchema.default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1).default("file:./dev.db"),
  REDIS_URL: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z.string().min(1).default("dev-only-secret-change-me"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:4000/api/v1"),
  CORS_ORIGINS: z.string().default("http://localhost:3000,http://localhost:4000"),
  AI_PROVIDER: z.string().trim().optional(),
  AI_DEFAULT_MODEL: z.string().trim().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(60000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
  AI_TOKEN_BUDGET: z.coerce.number().int().min(1).optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().url().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),
  OTEL_SERVICE_NAME: z.string().default("framelyt-api"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  JOB_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),
  JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  JOB_BACKOFF_MS: z.coerce.number().int().min(0).default(200),
  // 3.10.23: 3mb so the 3.10.22 import payload cap (2M chars) is reachable;
  // the validated default is written back to process.env by Nest ConfigModule.
  BODY_LIMIT: z.string().default("3mb"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  REDACT_SECRETS: boolFromString(true),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Parse env once. Throws plain text lines so startup errors are clear. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid server configuration:\n${lines.join("\n")}`);
  }
  const env = result.data;
  if (env.NODE_ENV === "production") {
    const problems: string[] = [];
    if (
      env.BETTER_AUTH_SECRET === "dev-only-secret-change-me" ||
      env.BETTER_AUTH_SECRET.length < 32
    ) {
      problems.push("BETTER_AUTH_SECRET must be set to a long random value in production");
    }
    if (env.CORS_ORIGINS.includes("localhost:3000")) {
      problems.push("CORS_ORIGINS must list real origins in production, not localhost");
    }
    if (problems.length > 0) {
      throw new Error(`Invalid server configuration:\n${problems.map((p) => `- ${p}`).join("\n")}`);
    }
  }
  return env;
}

export function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter((value) => value.length > 0);
}

const SECRET_KEY_PATTERN = /(SECRET|PASSWORD|API_KEY|TOKEN|PRIVATE|CREDENTIAL)/i;

/** Safe summary for diagnostics. Values are never shown. */
export function summarizeEnv(env: ServerEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      out[key] = "unset";
    } else if (SECRET_KEY_PATTERN.test(key)) {
      out[key] = "set (hidden)";
    } else {
      out[key] = String(value);
    }
  }
  return out;
}

export const packageName = "@onesource/config" as const;
export type PackageName = typeof packageName;
