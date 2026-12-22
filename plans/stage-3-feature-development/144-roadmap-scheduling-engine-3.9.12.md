# Stage 3.9.12 — Scheduling & Timeline Engine (Implementation Plan)

Status: Implemented against §16 of `docs/plans/stage_3.9.md` (subphase 3.9.12). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §16's inputs (estimates, dependencies, capacity, calendar, milestone constraints, priority) already exist on canonical items after Waves A–E; the missing piece was a deterministic compute core. Splitting it as a pure function (`computeSchedule`) with no DB/AI access makes the acceptance gate ("given fixed inputs, deterministic, explainable") testable by construction and lets 3.9.13 scenarios reuse it verbatim on in-memory clones.

## 2. Design

- **Shared contracts** (`roadmaps/scheduling.ts`): calculate input {startDate (ISO date), hoursPerDay default 8, holidays[], capacityPlanId?}; schedule {finishDate, items[{scheduledStart/Finish, durationWorkingDays, slackWorkingDays, onCriticalPath, unscheduledReason}], conflicts[{MILESTONE_TARGET|COMMITTED_DATE|DEPENDENCY_CYCLE}], criticalPath, capacityWarnings, unestimatedItemIds}.
- **Pure engine** (`roadmaps-schedule-engine.ts`): duration = ceil(estimate) working days (PERSON_DAYS/DAYS) or ceil(hours/hoursPerDay) (HOURS); missing estimate ⇒ zero-duration sequenced item flagged UNESTIMATED (+ listed in unestimatedItemIds). Working-day calendar skips Sat/Sun + explicit holidays. Forward pass over the DEPENDS_ON DAG (Kahn topo; leftovers = cycle conflicts, never a hang); backward pass clamps latest-finish at milestone target (else committed) dates → signed slack (negative = breach, surfaced as conflicts naming computed vs committed dates). Critical path = driving chain to project finish (dependency finish + 1wd == successor start), deepest dependent first.
- **Capacity feasibility** (advisory, user-locked scope): per AVAILABILITY periodStart bucket, demand = 1 person-day per active item per working day in the 7-day window vs recorded availability (optionally scenario-scaled); breach ⇒ warning string. No leveling/reassignment.
- **Endpoint:** `POST roadmaps/:id/schedule/calculate` (read access, ephemeral compute — recalculation from canonical data is the feature; no snapshot table in v1).
- **UI:** scheduling panel (start date, hours/day, holidays CSV, optional capacity plan) rendering finish, critical path titles, per-item `start → finish · slack Nd`, conflicts, warnings.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                                                                                      | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-scheduling.spec.ts` (chain Alpha5→Beta3→Gamma2→Launch from Mon 2026-01-05 finishes 2026-01-19 incl. weekend skip; criticalPath [Launch, Gamma, Beta, Alpha]; Parallel slack 10; MILESTONE_TARGET conflict vs 2026-01-15; unestimated flagged + zero-duration after Alpha; byte-identical repeat calculate; capacity warning at availability 2; cycle authoring guard 400; UI panel finish/critical/conflict) | pass   |
| Typecheck 21/21; shared/API/web builds                                                                                                                                                                                                                                                                                                                                                                                    | pass   |

## 4. Honest deferrals

No resource leveling or drag-reschedule (capacity check is warnings-only by locked scope); no persisted schedule snapshots/history (deterministic recompute; snapshots live inside scenario rows from 3.9.13); priority does not influence CPM dates (it ranks, it does not sequence — dependency order only); calendars are Mon–Fri + explicit holidays (no org calendar/team schedules); AI explanation of schedules arrives with 3.9.13 scenarios.
