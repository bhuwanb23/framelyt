# 174 — Application ledger + workflow engine (3.11.17 Wave E1)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §21 (3.11.17). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.17 E1 row).
MCP evidence: sequential-thinking design pass (5 thoughts; ledger/checkpoint/stale-abort/partial semantics settled before code); Serena `get_symbols_overview` on RequirementsService/RoadmapsService before executor design. Headroom: execution-trace class proven noop in Wave 0 smokes — bounded slices (`req3112-e1-*`).

## 1. Verdict

✅ GO. Durable ledger + ordered idempotent engine live; per-target executors land in Wave E2 behind the same dispatch.

## 2. Design

- Migration `20261224120000_stage31117_application_ledger`: `change_applications` (status QUEUED/RUNNING/SUCCEEDED/PARTIALLY_APPLIED/FAILED/ABORTED_STALE, UNIQUE idempotencyKey, checkpointIndex) + `change_operation_results` (UNIQUE(applicationId, operationIndex), per-op status PENDING/APPLIED/SKIPPED_FLAGGED/FAILED/STALE_ABORT, expected/applied versions).
- `DecisionsApplicationService`:
  - `approve` delegates to the canonical guarded transition (reviewer-only + SoD inherited, no duplicate logic).
  - `apply {idempotencyKey}`: replay with same key returns existing application; SoD (requester ≠ applier, 400); CR must be APPROVED (409); transitions APPROVED→APPLYING via canonical service; checkpoints all result rows PENDING _before_ execution; sequential loop with per-op live-version revalidation (mismatch ⇒ op STALE_ABORT + application ABORTED_STALE + CR FAILED, stop); checkpointIndex advances per op; final read-back verification of applied versions.
  - Outcomes: all applied/flagged ⇒ SUCCEEDED + CR APPLIED; mixed ⇒ PARTIALLY_APPLIED (CR stays APPLYING, retryable); none ⇒ FAILED + CR FAILED.
  - `retry`: resumes non-applied ops from checkpoints (APPLIED/SKIPPED rows untouched — exactly-once-in-effect); SUCCEEDED/ABORTED_STALE refused.
  - E1 executors: REVIEW_FLAG ⇒ SKIPPED_FLAGGED; CREATE_DECISION ⇒ draft decision via DecisionsService; entity-mutating kinds ⇒ FAILED "Wave E2" (dispatch point ready).
- Routes: `POST /change-requests/:id/{approve,apply}`, `POST /change-applications/:id/retry`, `GET /change-requests/:id/applications`, `GET /change-applications/:id`; web client fns added (panel in E2).

## 3. Tests / gate

| Gate                                 | Result                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Typecheck                            | 21/21                                                                                                            |
| API units                            | 317/317 (clean-env rerun; first attempt failed on missing DATABASE_URL in the detached shell, unrelated to code) |
| Migrations                           | applied                                                                                                          |
| E2E fixtures (success/stale/partial) | Wave E2                                                                                                          |

## 4. Deferrals

- Entity-mutating executors + retry-after-fix fixtures + progress panel → Wave E2.
- Compensation actions beyond flag-only (blueprint: "where safe") — recorded per-op as unavailable in E2 design.
