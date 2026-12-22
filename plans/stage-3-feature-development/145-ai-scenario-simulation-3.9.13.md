# Stage 3.9.13 — AI Scenario Simulation (Implementation Plan)

Status: Implemented against §17 of `docs/plans/stage_3.9.md` (subphase 3.9.13). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §17's signature flow (clone baseline → change assumptions → recalculate → compare → selectively adopt) decomposes cleanly once 3.9.12 exists as a pure engine: simulation is the same `computeSchedule` over a modified in-memory clone, so deltas are exact and the canonical roadmap is untouched by construction. Adoption semantics were user-locked: copying into a NEW roadmap (never overwriting canonical items in place).

## 2. Design

- **Storage:** `roadmap_scenarios` table (Wave G migration `20261221160000`): roadmapId FK cascade, projectId FK, name/description/status (DRAFT|ACTIVE|ARCHIVED per the 3.9.1 stub DTO), assumptionsJson, snapshotJson (summary + deltas + finishes), createdById.
- **Assumptions** (shared schema evolved from the 3.9.1 stub; create input drops body roadmapId — route param is authoritative): startDate, hoursPerDay, holidays, capacityPlanId, capacityChangePercent (-90..200, scales availability in feasibility check), excludeItemIds, delays[{itemId, extraWorkingDays}], milestoneTargetOverrides[{itemId, targetDate}], addedItems[{title, itemType, estimateValue?, estimateUnit?, parentTitle?}] (≤20, ≤500-style caps throughout).
- **Simulate** (`POST roadmaps/:id/scenarios/simulate`, read access, no writes): baseline vs scenario schedules from the same engine + deltas {finishShiftWorkingDays, delayedMilestones[{baselineFinish, scenarioFinish, shift}], delayedItemIds, affectedDependencyCount, criticalPathChanged}. Canonical rows byte-identical afterwards (E2E asserts estimate before/after).
- **CRUD:** create (member; clones + computes summary snapshot, audit `roadmap.scenario.created`), list/get, PATCH (member; assumption changes recompute the snapshot), DELETE (member, hard delete + audit).
- **Adopt** (`POST …/adopt`, member): creates a NEW roadmap copying canonical items with assumptions applied — excluded items omitted (children re-parent upward), delays folded into estimateValue (unit-aware: HOURS ×8 back-conversion, documented), milestone overrides applied, addedItems created with parentTitle resolution (unknown → root), DEPENDS_ON among copied items + IMPLEMENTS/CONTRIBUTES_TO links re-created, readiness/dateApproved carried via follow-up update. Source roadmap untouched (E2E asserts).
- **AI explain** (`POST …/explain`, member): structured generation over computed deltas ONLY (finish shift, delayed milestones, warnings as text context; shape block + `SCENARIO_EXPLAIN_JSON_REQUEST` marker + 3 bounded repairs, pattern copied from 3.9.5). Server appends the fixed conditional-results disclaimer. Fake-provider branch extracts delayed titles/shift deterministically. MiMo probe verified real-model narration cites the computed 2026-01-21 finish.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                        | Result       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| MiMo probe `req39-waveg-probe.mjs` (scenario summary finish 2026-01-21, delayedMilestoneCount 1, real-model explain cites computed dates + disclaimer)                                                                                                                                                                                                      | pass (10/10) |
| E2E `roadmap-scenarios.spec.ts` (simulate Beta+2 ⇒ Launch 01-19→01-21 shift 2, affectedDependencyCount 3, canonical estimate unchanged; capacity +200% clears baseline warning; CRUD DRAFT→summary→PATCH rename; adopt excludes Gamma + folds Beta estimate 3→5 into new roadmap only; fake-AI explain cites Launch + disclaimer; UI simulate/save/explain) | pass         |
| Typecheck 21/21; shared/ai-core/API/web builds; migration applied                                                                                                                                                                                                                                                                                           | pass         |

## 4. Honest deferrals

Budget-constraint scenarios deferred (no cost fields exist in payload or capacity schema — needs a cost model first); scenario approval is the status flag only (lifecycle in 3.9.18); no scenario-of-scenario branching (clones from canonical baseline only); PATCH has no optimistic lock (updatedAt only — concurrent editors last-write-wins, matches templates); capacityChangePercent scales availability buckets only (true team-size semantics need user-level calendars); addedItems are standalone in simulation (parentTitle resolves only at adoption time).
