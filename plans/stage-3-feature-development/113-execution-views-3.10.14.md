# 113 — Execution Boards & Views (3.10.14)

## One canonical model, shared filters

All views render the same non-archived task list through the pure `filterTasks` projection (`packages/shared/src/tasks.ts`): Sprint Board narrows to the ACTIVE sprint, My Tasks to the signed-in user (`useSession`), everything else unfiltered. A status change made on the board (drag-and-drop → the existing lifecycle transition endpoint, so 3.10.7 gates apply) is immediately reflected in List, Sprint Board, Calendar, and Timeline because they all read the shared refreshed state — the acceptance gate.

## Views

- **Kanban** (`Board`): existing status columns upgraded with HTML5 drag-and-drop onto columns; rejected gates surface the server error and reload.
- **Sprint Board**: same board component filtered to the active sprint; explicit empty state when no sprint is active.
- **Calendar**: month grid (prev/next), tasks placed on `dueDate` day cells (`groupTasksByDueDate`), undated bucket below; click opens the editor.
- **Timeline**: rows with span bars from `startDate→dueDate` (`taskTimelineRange`), due-only markers when no start date, overdue highlighting, click opens the editor. Row label/dates use narrow fixed widths so the track always gets space in the IDE's narrow center pane.
- **List** (existing) and **My Tasks** complete the set. Dependency Graph/Epic views pre-exist as endpoints/panels and were out of scope here.

## Gates proven

Unit: `filterTasks` (status/assignee/sprint/epic/search), `groupTasksByDueDate` bucketing, `taskTimelineRange` span/marker/none/swapped. API: `startDate` create/patch/clear round-trips inside `Subphase 3.10.13`. E2E `execution-studio.spec.ts` second journey: create+start sprint → dated self-assigned task → My Tasks → board drag BACKLOG→READY→IN_PROGRESS → Sprint Board sync → Calendar correct day → Timeline span → sprint completion carries task back (Sprint Board empty state).
