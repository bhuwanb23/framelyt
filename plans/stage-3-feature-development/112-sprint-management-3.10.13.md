# 112 — Sprint & Iteration Management (3.10.13)

## Model

Sprints are **optional**: `Task.sprintId` nullable — Kanban continuous-flow and simple task teams never create one. New `Sprint` table (project FK, name, goal, status PLANNED/ACTIVE/COMPLETED/CANCELLED, start/end dates, optional capacity hours, retrospective). Migration `20261222130000_stage31013_sprints` also adds `Task.startDate` (consumed by 3.10.14 Timeline). Deployed to dev.db and test.db.

## Lifecycle (deterministic, no AI)

- Create (PLANNED) → start (only one ACTIVE per project; second start → 409) → complete/cancel.
- Completion carries unfinished tasks back to the backlog (`sprintId=null`, `sprint.carryover` activity per task, version bumped); DONE/CANCELLED tasks keep their sprintId as history (pure `partitionCarryover`).
- Retrospective stored on the sprint at completion; finished sprints are immutable and reject new members.
- Membership via `POST .../sprints/:id/tasks` + `.../remove-tasks` (atomic, same-project, non-archived) or the editor sprint dropdown (`PATCH` task `sprintId`, sprint validated in-project).
- Progress/capacity summary is pure (`computeSprintSummary`): counts + committed/completed hours via the existing `estimateHours`; cancelled excluded from committed hours and progress denominator. Per-member load reuses 3.10.11 capacity.

Every sprint mutation writes an audit event (`sprint.created/started/completed/cancelled/updated/tasks_added/tasks_removed`); membership changes write per-task activity.

## UI

Sprints panel in Execution Studio: create form (name/goal/dates/capacity), sprint rows with status, progress bar, committed-vs-capacity hours, tasks, Start/Complete/Cancel actions, retrospective textarea (active sprint). Explorer gains a Sprints group. Editor sprint dropdown replaces the old disabled placeholder; optional start-date field added beside due date.

## Gates proven

Unit (tasks-contracts, 24 tests total): sprint date validation, summary math, carryover partition, startDate/sprintId schema acceptance. API `Subphase 3.10.13`: create → add (atomic reject on unknown id) → drive tasks DONE/IN_PROGRESS → start (second ACTIVE 409) → complete with retrospective → DONE retained in sprint, unfinished carried to backlog with history, startDate round-trips and clears; viewer 403/200, outsider 404.
