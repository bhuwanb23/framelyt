# 107 — Task Editor & Detail Workspace (3.10.8)

## Editor panel (`TaskEditorPanel` in execution-studio.tsx)

Replaces the 3.10.3 summary panel. Fields: title, description (textarea lean cut — rich-text reuse deferred), type, priority, status (select with workflow-invalid options disabled; saves go through the lifecycle endpoint so gates apply, cancellation reason field appears when needed), assignee (workspace members), parent/epic (kind-filtered), estimate value+unit+uncertain, due date, acceptance criteria (one per line), source links (list/unlink/add), comments (list/add), activity history. Sprint shown disabled (3.10.13).

## Conflict handling

Save sends the optimistic `version`. A 409 surfaces an inline alert with **Reload latest** (refetches the task) — concurrent edits never silently overwrite. Editor remounts on `id:version` so saved state is always server truth. Estimate changes append `TaskEstimate` history; assignee changes append `TaskAssignment` + `task.assigned` audit (service-side, 3.10.2).

## Gates proven

Web build green. API `Subphase 3.10.8`: all editor fields persist (TESTING/HIGH/assignee/6 DAYS uncertain/due date/criteria), estimate+assignment history rows written, stale-version save 409 leaves server title intact, comments add/list, source-link unlink.
