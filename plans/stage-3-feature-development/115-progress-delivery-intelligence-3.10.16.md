# 115 — Progress & Delivery Intelligence (3.10.16)

## Engine

Deterministic only — no AI. Pure `computeProgressDashboard(tasks, activities, {from?, to?})` in shared contracts, fed by project tasks + task activities:

- **Count completion rate** — DONE / non-cancelled; cancelled tasks are excluded from every denominator.
- **Estimate-weighted rate** — DONE estimate-hours / total estimate-hours via `estimateHours` (DAYS×8, POINTS×4, HOURS×1); unestimated tasks contribute 0h and are called out in `limitations[]` instead of silently distorting the rate.
- **Throughput** — DONE-transition activities bucketed by UTC Monday week; `throughputPerWeek` divides by the observed span (or explicit from/to window). Reopened tasks count each completion event; status counts always use current status.
- **Cycle time** — first IN_PROGRESS → first DONE per task; **lead time** — createdAt → first DONE. Averages exclude tasks without a recorded span, again via `limitations[]`.
- **Estimated vs actual** — total estimated hours vs summed cycle hours.
- **Rollups** — per-sprint via `computeSprintSummary`, per-epic via `computeRollup` (leaves only).

`computeSprintBurndown(sprintId, start, end, tasks, activities)` reconstructs the daily remaining count/hours series: a task counts on day D when created on/before D and its first DONE/CANCELLED activity is after D (≤366 days).

## API

- `GET /projects/:id/tasks/progress?from&to` → `ProgressDashboard` (viewer-readable; outsider 404).
- `GET /projects/:id/tasks/progress/sprints/:sprintId` → `SprintBurndown`.

## UI

Progress panel in Execution Studio: KPI cards (completion, weighted, remaining/WIP/blocked, cycle/lead, est-vs-actual, throughput), weekly throughput bars, sprint + epic progress lists, sprint burndown with sprint picker, limitations footnote.

## Gates proven

Unit: cancelled exclusion + weighted/count divergence (1/3 vs 0.25), unestimated limitation note, reopened-task current-status counting with first-span cycle math, burndown monotonic series excluding done/cancelled tasks. API `Subphase 3.10.16`: seeded 2h-done / 6h-ready / unestimated / 100h-cancelled fixture yields exact dashboard numbers (completion 1/3, weighted 0.25, estimated 8h, one DONE event in throughput), outsider 404, and a sprint burndown ending at exactly the remaining READY task (1 task, 6h).
