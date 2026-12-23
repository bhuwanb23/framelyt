# 101 — Task Domain & Data Model (3.10.2)

## Migration `20261222120000_stage3102_execution_tasks`

New tables: `tasks` (stable cuid + per-project human key `TASK-NNN` sequenced via `Project.taskKeyCounter`, kind EPIC/TASK/SUBTASK, self-relation parent, type/status/priority/priorityRank, estimate value+unit+uncertain flag, dueDate, acceptanceCriteriaJson, sourceLinksJson, archivedAt, optimistic `version`), `task_dependencies` (typed directed edges, unique triple), `task_assignments`, `task_estimates` (history rows), `task_verifications`, `task_comments`, `task_activities` (actor/action/before/after), `execution_member_profiles` (capacity/skills/unavailable), `task_workflows` (per-project config, lazy-seeded in 3.10.7). Sprint tables deferred to 3.10.13.

## Service (`apps/api/src/tasks/`)

- CRUD + archive/restore + source-link/unlink + comments + history under `/projects/:projectId/tasks` and `/tasks/:id/...`.
- Every mutation writes `TaskActivity` + audit (`task.created/updated/status_changed/assigned/archived/commented`); estimate changes append `TaskEstimate` history; assignee changes append `TaskAssignment`.
- Optimistic version check → 409 on concurrent edit. Identity (`key`) and history survive revise/archive. DTO exposes `verified` (any PASSED verification) distinctly from status.
- Authz: outsider 404, viewer 403 on mutations, viewer reads allowed.

## Gates proven

API test `Subphase 3.10.2`: create epic/task (TASK-001/002), revise bumps version, stale write 409, source link persists, comment + activity history (created/updated/archived/commented), archive retrievable via filter, viewer 403, outsider 404.
