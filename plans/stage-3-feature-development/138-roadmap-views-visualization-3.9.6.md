# Stage 3.9.6 — Roadmap Views & Visualization (Implementation Plan)

Status: Implemented against §10 of `docs/plans/stage_3.9.md` (subphase 3.9.6). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Every §10 view is a pure projection of the canonical Wave A items — no view owns data — so "synchronized" holds by construction: one item set, shared filters, and drag writes go through the same version-checked update path as the editor (stale drags surface 409 instead of silently overwriting). Saved views are per-user rows (`roadmap_saved_views`, Wave C migration), mirroring the 3.8 navigator pattern.

## 2. Design

- **View types** (`roadmapViewTypeSchema`): NOW_NEXT_LATER, TIMELINE, QUARTERLY, RELEASE, KANBAN, GANTT, DEPENDENCY_GRAPH, GOAL_BASED. Default KANBAN.
- **Shared filters** (`roadmapViewFiltersSchema` {search, itemType, planningStatus, nowNextLater}) applied client-side to the already-loaded item set in every view; timeline/quarterly/release/goal/gantt/graph renderers split into `roadmaps-static-views.tsx` + `roadmaps-graph-gantt.tsx` (400-line rule).
- **Drag-and-drop:** Kanban cards (`Plan item <title>`) drag between status columns; Now/Next/Later columns accept nowNextLater drops. Both persist via `updateRoadmapItem` with `expectedVersion`; failures surface in the panel alert region.
- **Gantt-lite:** relative date bars for items with both start+end dates (aria-labelled `Gantt bar <title>`); rendering only — no rescheduling (3.9.12).
- **Dependency graph:** SVG, ≤40 nodes, depth = longest DEPENDS_ON chain (cycle-safe DFS), edges to in-window dependencies. Read-only; authoring lands in 3.9.9.
- **Quarterly:** UTC year-quarter buckets of startDate ?? targetDate, else "Unscheduled". **Release:** RELEASE items as headers (target/committed shown), children grouped under them, rest "Unassigned". **Goal-based:** groups by CONTRIBUTES_TO goal titles, fallback "No goal".
- **Saved views:** CRUD on `roadmap_saved_views` (own rows only; list filtered by userId), storing viewType + filtersJson; applying restores both.

## 3. Tests and gate

| Gate                                                                                                                                                                     | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| E2E `roadmap-views.spec.ts` (kanban drag → PLANNED persisted via API poll, Gantt bar, NNL NOW column, Timeline dates, Goal-based "No goal" group, saved-view round-trip) | pass   |
| Typecheck 21/21; web production build                                                                                                                                    | pass   |
| API links/saved-view routes exercised by spec (201 create, list)                                                                                                         | pass   |

## 4. Honest deferrals

Gantt is rendering-only (scheduling engine and drag-reschedule are 3.9.12); dependency graph renders existing edges read-only (authoring/analysis in 3.9.9); graph caps at 40 nodes with an honest truncation note; quarterly buckets are UTC calendar quarters (no fiscal calendars or zoom levels); no custom board columns.
