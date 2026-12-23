# Stage 3.9.11 — Capacity Planning (Implementation Plan)

Status: Implemented against §15 of `docs/plans/stage_3.9.md` (subphase 3.9.11). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The Wave A tables already encode the right grain — plan-level unit (mixing units inside a plan is impossible by construction), entries keyed by user + ISO period date + kind, optional item allocation — so 3.9.11 is service semantics + rollup math, not new storage. Over-allocation is deliberately conservative: allocation + commitments vs recorded availability, with holidays reported but not netted (availability entries should already exclude them; double-subtracting would understate capacity).

## 2. Design

- **Shared contracts** (`roadmaps/capacity.ts`): unit reuse (`HOURS|PERSON_DAYS|DAYS` via estimateUnitSchema), kinds AVAILABILITY|ALLOCATION|HOLIDAY|COMMITMENT, periodStart `YYYY-MM-DD` regex, plan/entry DTOs, workload rows + role totals + warnings.
- **Service** (`roadmaps-capacity.service.ts`): member-gated plan/entry writes on the plan's project; entry `itemId` must be a ROADMAP_ITEM in the same project (404 otherwise); archived-project 409 on plan create.
- **Workload** (`GET capacity-plans/:id/workload`): per user+period sums (availability/allocation/holiday/commitment), per-item allocation breakdown, `hasAvailability`/`overAllocated` flags (only judged when availability recorded), role totals with the same rule, human-readable warnings for both levels.
- **UI:** capacity panel — create plan (name+unit), plan picker, entry form (user/role/period/kind/value/item), workload list with per-item allocations + warnings section.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                          | Result |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-capacity.spec.ts` (UI plan create + AVAILABILITY/ALLOCATION entries; workload row `availability 10 · allocation 12` with `Booking: 12`; over-allocation warning in panel; API entryCount/HOLIDAY/workload flags; bad itemId 404) | pass   |
| Typecheck 21/21; API + web builds                                                                                                                                                                                                             | pass   |

## 4. Honest deferrals

Users are free-text ids in entries (no member-picker — workspace member listing was not exposed to this surface); no periods calendar/fiscal alignment (ISO date buckets only); no availability computation from calendars/holidays (kinds are reported side-by-side, netting is the planner's model); allocations do not feed the 3.9.12 scheduling engine (deferred with it); workload judged only per-entry-period (multi-period cumulative overload is scheduling territory).
