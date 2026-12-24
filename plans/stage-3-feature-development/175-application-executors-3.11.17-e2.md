# 175 — Application executors, retry, progress UI (3.11.17 Wave E2)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §21 (3.11.17). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.17 E2 row).
MCP evidence: Serena `find_symbol` on `updateRequirement`/`updateRoadmapItem`/`updateTask`/`updateEntity` signatures before executor wiring; `get_diagnostics_for_file` clean on the application service. Headroom: application-log class proven noop in Wave 0 smokes — bounded slices (`req3112-e2-*`).

## 1. Verdict

✅ GO. Acceptance gate met: approved changes apply exactly once in effect; partial failures visible (PARTIALLY_APPLIED + per-op rows) and recoverable (checkpoint retry).

## 2. Design

Executors dispatch on live target type, always through owning domain services (never raw Prisma writes):

- REQUIREMENT → `RequirementsService.updateRequirement`, whitelisted `payload.set` fields + kind defaults (SCOPE_REMOVE→scope OUT_OF_SCOPE, CANCEL→lifecycle ARCHIVED, DEFER→releaseTarget).
- ROADMAP_ITEM → `RoadmapsService.updateRoadmapItem` (CANCEL→planningStatus CANCELLED, DEFER/SCOPE_REMOVE→nowNextLater LATER).
- DECISION → `DecisionsService.updateDecision` non-material fields only (material edits on APPROVED decisions are refused by the domain service → honest FAILED op).
- TASK (product entity) → `ProductBrainService.updateEntity` payload merge / ARCHIVED on CANCEL.
- CREATE_DECISION (no target) → draft decision via DecisionsService; REVIEW_FLAG → SKIPPED_FLAGGED (documents/canvas flag-only); unsupported type/kind → FAILED with reason (visible, never silent).
- Read-back verification after every APPLIED op (live version must equal appliedVersion).
- Progress UI in the changes panel: Apply (APPROVED rows only), Application inspector with per-op status/detail, Retry on PARTIALLY_APPLIED.

## 3. Tests / gate

| Gate                               | Result                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E `decision-application.spec.ts` | pass — success (scope-remove applied, CR APPLIED), SoD apply 400, idempotent replay (same application, requirement version stable), stale abort (ABORTED_STALE + CR FAILED, no write), partial (req applied, GOAL op FAILED, CR stays APPLYING) + retry (applied op not re-applied), viewer 403, UI block |
| Typecheck                          | 21/21                                                                                                                                                                                                                                                                                                     |
| First-run catch                    | spec fixture: CR must walk DRAFT→…→READY_FOR_REVIEW before approve (fixed in spec)                                                                                                                                                                                                                        |

## 4. Deferrals

- Compensation/rollback of applied ops (blueprint: "where safe") — v1 compensates nothing; applied ops are versioned domain edits reversible via new change requests. Documented in plan 174.
- Parallel op execution (sequential by design).
