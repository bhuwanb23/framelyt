# 119 — Notifications & Reporting (3.10.20)

## Model

Migration `20261223110000_stage31020_notifications`:

- `Notification` — per-user inbox row (userId, projectId, workspaceId, kind, title, body, entityKind/entityId, readAt). Kinds: `task.assigned`, `task.status_changed`, `comment.mentioned`, `risk.detected`, `impact.pending`, `agent.completed`, `report.weekly`.
- `NotificationPreference` — (userId, scope) unique; scope `""` = global, else projectId; `prefsJson` holds a per-kind boolean map. Project prefs override global; a missing kind means enabled (`shouldNotify` is false only on explicit `false`).

## Fan-out (deterministic, in-app only)

`TasksService.notifyUsers` dedupes recipients, drops the actor, filters by merged preferences, and `createMany`s rows. Hooked at the existing writers:

- **task.assigned** → new assignee on createTask and on assignment change in updateTask.
- **task.status_changed** → assignee on transitionTask.
- **risk.detected** → new owner when a risk PATCH assigns one.
- **impact.pending** → all non-viewer workspace members when Living Tasks detects an impact.
- **agent.completed** → actor receipt when an agent tool actually applied a write (execution-agent service).
- **comment.mentioned** → wired in 3.10.21 with mention parsing.

## API

- `GET .../tasks/notifications?unreadOnly&limit&offset` → `{items, unreadCount}` (own inbox only).
- `POST .../notifications/:id/read`, `POST .../notifications/read-all` → `{updated}`.
- `GET/PUT .../notification-preferences` → merged prefs; PUT merges into project scope.
- `GET .../tasks/reports/weekly` — derived on read: progress dashboard (3.10.16) + risk totals/top-5 (3.10.17) + own notification digest (`groupNotificationsByKind`) + AI narrative via `generateStructured` with fake marker `WEEKLY_REPORT_JSON_REQUEST` (deterministic fallback text when no provider).

## UI

Notifications panel in Execution Studio: unread count, latest 10 rows (kind, timestamp, title/body; unread bold), click = mark-read + select task, Mark-all-read, per-kind preference checkboxes, Weekly report button rendering summary/bullets/risk+digest line.

## Gates proven

Unit: `shouldNotify` matrix (null/empty/missing = enabled, explicit false suppressed) and `groupNotificationsByKind` counts/latest/sort. API `Subphase 3.10.20`: create-with-assignee notifies assignee and not actor; preference-off suppresses the next assignment; status transition notifies; mark-read persists and read-all zeroes unread; weekly report composes with dashboard totals ≥2 and "Weekly report" narrative; outsider 404.
