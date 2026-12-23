# 106 — Task Lifecycle & Workflow Engine (3.10.7)

## Engine

- `checkTransitionGate` (shared, pure): workflow table check + required-field gates. BACKLOG → READY requires acceptance criteria and an estimate (or explicit `estimateException`); CANCELLED requires a reason. Invalid transitions return 400 with the unmet list. Same-status is a no-op pass.
- Default workflow: BACKLOG → READY → IN_PROGRESS → BLOCKED → IN_REVIEW → DONE (+ CANCELLED), reopen DONE → IN_PROGRESS.
- **DONE ≠ VERIFIED**: the gate never touches verification; DTO keeps `status` and `verified` distinct.

## Per-project config

`TaskWorkflow` rows lazily seeded with defaults on first use. `GET /projects/:id/tasks/workflow` (any member), `PATCH` (member+) merges `states`/`transitions` over current config — enums validated by zod. Studio disables transition buttons the default workflow forbids.

## Enforcement points

`POST /tasks/:id/transition` **and** status changes via PATCH both run the gate. Every transition writes `TaskActivity` (actor + before/after + timestamp) and audit (`task.status_changed` / `task.completed` / `task.reopened` / `task.blocked`).

## Gates proven

Unit: transition matrix + READY/CANCELLED gates (contracts 8/8). API `Subphase 3.10.7`: BACKLOG→DONE 400, READY blocked without criteria/estimate, exception path works, full happy path to DONE (`verified=false`), reopen, history contains completed/reopened, viewer 403, custom workflow removing BACKLOG→CANCELLED is honored.
