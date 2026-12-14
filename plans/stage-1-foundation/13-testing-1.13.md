# Phase 1.13: Testing Infrastructure

User text received Dec 14, 2026. Goal: automated validation before major features.

## Build decisions (this repo)

- Vitest 3 in shared, config, observability, ai-core, worker, api.
- Supertest for API integration. Dedicated `test.db` SQLite file.
- Playwright smoke test. Uses system Chrome locally (`PLAYWRIGHT_CHANNEL=chrome`), Chromium in CI.
- A circular import in shared broke under ES modules. Fixed by moving base schemas to `schemas.ts`.
- Nest DI needs explicit `@Inject` under Vitest. Applied to controllers and AI service.
- Coverage prints per package. Shared above 90 percent lines.

## Acceptance

Unit, API integration, and browser smoke tests run green locally. Recorded in tracker.
