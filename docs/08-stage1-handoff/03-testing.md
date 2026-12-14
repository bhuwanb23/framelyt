# Testing Guide

## Unit tests (Vitest)

```bash
pnpm --filter @onesource/shared test
pnpm --filter @onesource/config test
pnpm --filter @onesource/observability test
pnpm --filter @onesource/ai-core test
pnpm --filter @onesource/worker test
```

Each run prints coverage. Shared is above 90 percent lines. Others print their own numbers.

## API integration tests (Supertest)

```bash
DATABASE_URL="file:./test.db" pnpm --filter @onesource/api test
```

The database test uses a dedicated `test.db` file. It never touches `dev.db`.

## All tests

```bash
pnpm test
```

## Browser E2E (Playwright)

```bash
pnpm exec playwright test
```

On this Windows machine, use the installed Chrome:

```bash
PLAYWRIGHT_CHANNEL=chrome pnpm exec playwright test
```

CI installs Chromium and runs the same smoke test.

## Security scan

```bash
pnpm security:check
```

Test files with fake values are excluded. Real source and config files are always checked.
