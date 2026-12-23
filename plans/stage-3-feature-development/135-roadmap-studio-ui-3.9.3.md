# Stage 3.9.3 — Roadmap Studio UI: Native IDE Planning Environment (Implementation Plan)

Status: Implemented against §7 of `docs/plans/stage_3.9.md` (subphase 3.9.3). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound as a shell-first slice: the blueprint's three-region layout (explorer / workbench / AI assistant) is established now with fully functional create/edit on the canonical model; the multi-view workbench contents (timeline, board, dependencies, capacity, scenario comparison) and drag-and-drop arrive with their owning subphases (Waves C–E) rather than as dead placeholder chrome. The pre-existing "Roadmaps" sidebar entry and explorer group made this a registration exercise, not new navigation.

## 2. Design

- **Registration:** `RoadmapsWorkspace` mounted in `editor-area.tsx` on the existing `tab.title === "Roadmaps"` pattern; `ENTITY_GROUPS.Roadmaps` extended with `ROADMAP`/`ROADMAP_ITEM` (legacy `MILESTONE` special-case in the explorer kept).
- **Shell (Wave A scope):** left roadmap explorer (search, create, select), center planning-items panel (list with type/status/version, add-item form with type + parent selects), right item editor (title, planning status, priority; version-checked save). Aria-labelled regions (`Roadmap explorer`, `Roadmap items`, `Roadmap item editor`) following `requirements-*` spec conventions.
- **Not in this wave (by design):** the eight synchronized views (3.9.6, Wave C), AI assistant panel actions (3.9.5 generate lands Wave B; panel region wired then), drag-and-drop/inline-edit/zoom/date-navigation/keyboard shortcuts (Wave C views own these interactions; saved views are Wave C view-config).

## 3. Tests and gate

| Gate                                                                                                                                | Result |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-workspace.spec.ts` (UI create roadmap → add initiative → add child feature → edit status/priority → version 2 visible) | pass   |
| Acceptance gate: navigate and edit items in the IDE without losing changes (version-checked saves, 409 surfaced)                    | pass   |

## 4. Honest deferrals

No view-switcher chrome until Wave C supplies the views it switches between. Capacity and scenario-comparison workbench regions arrive in Waves E and 3.9.13 respectively; the regions are panel slots in the workspace layout, not empty boxes shipped now.
