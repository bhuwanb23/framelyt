# Phase 1.10: Background Worker Foundation

Goal: prepare for long-running research, generation, and agent operations.

## User text (as sent)

- 1.10.1 Redis setup for local development.
- 1.10.2 Queue setup with BullMQ.
- 1.10.3 Dedicated worker process (`apps/worker`).
- 1.10.4 Job contracts: job ID, job type, payload, status, created at,
  started at, completed at, error.
- 1.10.5 Reliability controls: retry policy, exponential backoff, timeout,
  failed-job inspection, idempotency, graceful shutdown.
- 1.10.6 Test job: API submits job -> Redis queue -> worker executes ->
  job completes -> API reports result.

Acceptance gate: a submitted job is processed successfully, and a controlled
failure follows the configured retry policy.

## Build decisions (this repo)

- BullMQ + Redis is the real path when `REDIS_URL` is reachable.
- This machine has no Redis and no Docker today (checked Dec 14, 2026).
  So the queue layer has one interface with two engines:
  BullMQ/Redis when reachable, and an in-process engine with the same
  contracts when Redis is absent. The fallback logs a clear warning.
  It never pretends Redis was used. This matches the SQLite decision style:
  simple local path first, real service when installed.
- Job contract and retry policy live in `@onesource/shared` so API and
  worker use one definition.
- Diagnostic jobs only in this phase: `diagnostic.ping` (succeeds) and
  `diagnostic.fail` (always throws, proves retry then failed state).
- API: `POST /jobs/diagnostic`, `POST /jobs/diagnostic-fail`,
  `GET /jobs`, `GET /jobs/:id` behind the session guard.
- Worker app runs the same handlers over BullMQ when Redis exists.
- Idempotency: caller may send an idempotency key; a repeat submission
  returns the existing job instead of a second execution.
