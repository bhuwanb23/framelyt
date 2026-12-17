import { defineConfig, devices } from "@playwright/test";

// Phase 1.13.5: browser smoke tests. Starts API and web for the test run.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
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
          reuseExistingServer: true,
          timeout: 300_000,
          env: {
            DATABASE_URL: "file:./dev.db",
            BETTER_AUTH_SECRET: process.env.E2E_BETTER_AUTH_SECRET ?? "e2e-test-value",
            // E2E runs many fake users from one loopback IP; the per-IP
            // rate-limit bucket would otherwise 429 the IDE boot flow.
            RATE_LIMIT_MAX: "5000",
            AUTH_RATE_LIMIT_MAX: "1000",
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
