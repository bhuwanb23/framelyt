# Stage 3.5.19 — Continuous Research Monitoring (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.5.md` (subphase 3.5.19), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with the scheduling decision made explicit: prior subphases locked "lean monitoring = on-demand snapshot diffs, no scheduling" and Redis/BullMQ is not live-tested in this environment. 3.5.19 therefore ships **DB-backed monitor definitions + an in-process scheduler tick** — durable rows, bounded interval, no new infrastructure. Swapping the tick for BullMQ later changes only `monitor-scheduler.ts`.

## 2. Design

- **Schema:** `ResearchMonitor` model + migration (`topic, capability, sourceIdsJson, frequencyMinutes, budgetJson, enabled, lastCheckedAt, lastStatus, lastError, consecutiveFailures`). Shared contracts in `packages/shared/src/research/monitor.ts`.
- **Policy** (`monitoring/monitor-policy.ts`, pure): due = enabled + frequency elapsed; over-budget watch lists are skipped with a recorded reason; 3 consecutive failures auto-disable until a human re-enables (re-enabling resets the counter).
- **Check** (`monitoring/monitor.service.ts`): watched sources (explicit ids, or all session sources capped by budget) are re-acquired through the existing 3.5.6 pipeline (`acquireUrl`, guarded fetch + hash + dedupe + versioning). `deduplicated` or same content hash = unchanged; a new hash = changed. A change creates exactly one reviewable **UNVERIFIED finding** linked to the fresh source evidence with old→new hash notes. Approved findings, Brain entities, and decisions are never touched by a check.
- **Scheduler** (`monitoring/monitor-scheduler.ts`): 60s unref'd interval, concurrency-guarded, due-only (max 20 per tick), failures recorded on the monitor row. State is durable on the row, so restarts resume the schedule.
- **Routes:** `POST/GET research/:id/monitors`, `PATCH/DELETE research/:id/monitors/:monitorId`, `POST research/:id/monitors/:monitorId/check`.

## 3. Tests and gate

`monitoring/monitor-policy.test.ts`: due/boundary/disabled, budget, auto-disable, truncation. Gate: **a monitor detects a seeded source change, records the evidence, and generates a reviewable update without modifying approved product decisions** — detection path is hash comparison through the tested acquisition pipeline; the seeded-change end-to-end proof runs in the 3.5.22 journey (Test J) against fixture sources.

## 4. Honest deferrals

No engine re-analysis on change (the reviewable finding is the bounded output; re-running market/competitor analysis stays a manual, budgeted act). No email/push delivery — "notification" is the finding + monitor status surface (in-app only, per `notifyJson` default). No Redis-backed scheduling (see verdict). Pricing/release/news watch _types_ are represented as topics+capabilities over watched sources, not bespoke scrapers.
