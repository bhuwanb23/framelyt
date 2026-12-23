import { defineConfig } from "vitest/config";

// API integration tests boot the full Nest app and issue real HTTP calls;
// several long-running matrix tests (e.g. Subphase 3.2.14) exceed the
// 5s default timeout on a loaded dev machine. 60s matches the E2E budget.
export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
