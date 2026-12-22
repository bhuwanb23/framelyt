import { defineConfig, devices } from "@playwright/test";

// Phase 1.13.5: browser smoke tests. Starts API and web for the test run.
//
// AI provider modes:
// - Default (deterministic suite): the API boots with AI_PROVIDER=test so
//   every existing spec keeps the fast fake provider and its exact strings.
// - OLLAMA_E2E=1: the API boots against the local Ollama model
//   (mimo-v2.6:9b) for the opt-in real-model specs in tests/e2e/ollama/.
//   Those specs run serially (single worker) and size their own timeouts
//   from measured local-inference latency. The API server is never reused
//   in this mode — a stale test-provider listener would silently serve the
//   wrong provider, so Playwright fails loudly instead.
const ollamaE2e = process.env.OLLAMA_E2E === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: ollamaE2e ? 1 : undefined,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PLAYWRIGHT_CHANNEL ?? undefined,
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : [
        {
          command:
            "pnpm --filter @onesource/database exec prisma migrate deploy && pnpm --filter @onesource/api start",
          cwd: ".",
          url: "http://localhost:4000/api/v1/health/live",
          reuseExistingServer: !ollamaE2e,
          timeout: 300_000,
          env: {
            DATABASE_URL: "file:./dev.db",
            BETTER_AUTH_SECRET: process.env.E2E_BETTER_AUTH_SECRET ?? "e2e-test-value",
            // E2E runs many fake users from one loopback IP; the per-IP
            // rate-limit bucket would otherwise 429 the IDE boot flow.
            RATE_LIMIT_MAX: "5000",
            AUTH_RATE_LIMIT_MAX: "1000",
            ...(ollamaE2e
              ? {
                  AI_PROVIDER: "openai-compatible",
                  OPENAI_BASE_URL: "http://localhost:11434/v1",
                  OPENAI_API_KEY: "ollama",
                  AI_DEFAULT_MODEL: "mimo-v2.6:9b",
                  AI_TIMEOUT_MS: "300000",
                  // Never let a polluted shell env silently fall back to the
                  // fake provider mid-spec: empty disables the gateway
                  // fallback (config.get(...) || undefined).
                  AI_FALLBACK_PROVIDER: "",
                  AI_FALLBACK_MODEL: "",
                }
              : { AI_PROVIDER: "test" }),
          },
        },
        {
          command: "pnpm --filter @onesource/web start",
          cwd: ".",
          url: "http://localhost:3000",
          reuseExistingServer: true,
          timeout: 300_000,
          env: { NEXT_PUBLIC_API_URL: "http://localhost:4000/api/v1" },
        },
      ],
});
