# 102 — Execution Studio UI (3.10.3)

## Registration

The IDE feature nav already carried a "Tasks" section; `editor-area.tsx` now renders `ExecutionStudio` for it (mirrors Research/Ideation section pattern). No shell changes beyond the one branch + import.

## UI (`apps/web/src/components/ide/tasks/execution-studio.tsx`)

- **Execution Explorer** (left): Epics / Backlog / Active / Done / Archived groups with counts (`explorer-group-*`), click-to-select.
- **Workbench** (center): inline quick-create (title-first, `task-create-input/button`), List view (`task-list`) and kanban-lite Board (`task-board`, columns BACKLOG→DONE), selected-task panel with status transition buttons + archive. Cards show `TASK-NNN` key and VERIFIED badge when any verification PASSED.
- **Client** `apps/web/src/lib/api/tasks.ts`: create/list/get/update/transition/archive/restore/source-links/history/comments over `apiFetch`.

Epic grouping is kind-based; Active = READY/IN_PROGRESS/BLOCKED/IN_REVIEW. Sprint groups arrive with 3.10.13.

## Gates proven

Web build/typecheck green (includes the full task client + studio); studio endpoints already covered by the 3.10.2 API test (create/list/get/archive/history).
