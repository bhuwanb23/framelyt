# 186 — Stage 3.15 Wave E: Visibility — Notifications & Activity (3.15.15–3.15.16)

Migration: `20261225203000_collaboration_notifications` (Notification
`dedupeKey`/`groupKey`/`deepLink`/`deliverAfter` + unique
`(userId, dedupeKey)`; new `collaboration_preferences`). Builds green;
API it green; E2E `collab-inbox.spec.ts` green.

Incident note: the first migration file accidentally stripped the
`ALTER TABLE` statements (helper anchored on first `CREATE TABLE`);
both DBs were repaired in place (columns/indexes added, migration
record finished_at set) and the helper fixed for later waves.

## 3.15.15 Notification Engine

`notifyUsers` (collaboration/notifications.service.ts) is the canonical
fan-out: per-recipient dedupe (default key `kind:entityKind:entityId`,
overridable — reviews include a version/status suffix so resubmissions
re-notify), actor exclusion, tasks `NotificationPreference` kind-mutes
(global + per-project), `CollaborationPreference.mutedKinds`, and
quiet-hours deferral (`deliverAfter` = window end; deferred rows are
hidden from inbox + unread counts until due). Wired into mentions
(processMentions) and review requested/decided events; other legacy
emit sites (task assignments etc.) keep their writers but surface in
the same inbox.

Inbox API: `GET /notifications/inbox` (workspace filter, unreadOnly,
cursor `before`), `GET /notifications/unread-count`,
`PATCH /notifications/:id/read` (owner-only, else 404),
`PATCH /notifications/read-all`, `GET|PATCH /notifications/preferences`.
UI: `NotificationInbox` panel slot (unread count, click-to-read +
deep-link follow).

## 3.15.16 Activity Feed & Change History

Read-side projection over `AuditEvent` (never writes): friendly labels
for known actions, actor name resolution, target/project extraction
from audit metadata. `GET /workspaces/:id/activity` supports actor,
since/until, entityId (artifact history), projectId filters with
cursor pagination; `GET .../activity/:entryId` for audit navigation.
UI: `ActivityPanel` in the collaboration panel (artifact-scoped).

## Known limitations

- Quiet hours evaluated in UTC (no per-user timezone field yet).
- Deep links point at the project URL; IDE query-param routing to the
  exact artifact/review is not interpreted yet.
- Grouping is stored (`groupKey`) and returned; inbox UI does not yet
  collapse groups visually.
- Activity projectId filtering depends on audit metadata carrying
  `projectId` (present for collaboration events; legacy events may
  omit it and only appear in unfiltered feeds).
