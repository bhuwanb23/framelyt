# Stage 3.11.3 — Decision Intelligence Studio UI (Implementation Plan)

Status: Implemented against §7 of `docs/plans/stage_3.11.md` (subphase 3.11.3). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.3 row after 3.11.2).

## 1. Verdict on the written plan

Sound. The shell already had the "Decisions" feature-navigation section and an explorer entity group mapping DECISION; only the editor-area branch was missing. The three-region layout (Explorer / Workbench / AI Assistant) maps cleanly onto the established workspace pattern (roadmaps-workspace conventions: region aria-labels, inline CSS-var styles, version-checked saves, reload idiom).

## 2. Design

- **Routing:** `tab.title === "Decisions"` branch in editor-area.tsx renders `DecisionsWorkspace` (import updated); no other shell changes needed.
- **Client** (`apps/web/src/lib/api/decisions.ts`): list/get/create/update/history mirroring the roadmaps client (`apiFetch` + local `json()` POST helper, PATCH spread).
- **Workspace** (`decisions-workspace.tsx`, ~200 lines): explorer region (aria "Decision explorer") with server search input, grouped register (Pending = DRAFT/PROPOSED/IN_REVIEW(/REJECTED), Active = APPROVED, Superseded = SUPERSEDED/ARCHIVED), create form (title/question/choice → DEC key in confirmation, auto-selects the new decision). Workbench region (aria "Decision workbench") is `decisions-detail-panel.tsx`: key/status/category/version meta, editable title/question/choice/rationale, assumptions + alternatives (selected flag) read-out, Save (version-checked), revision history list.
- **Race fix carried over from 3.9 Wave D:** the detail sync effect resets transient message/error only when the selected decision id changes (`prevIdRef`), so the parent reload after save cannot erase the confirmation. Assistant region (`decisions-assistant-panel.tsx`) ships disabled action buttons labelled with their future waves.
- Later waves extend the workbench (alternatives editor Wave G, evidence Wave H, lifecycle controls Wave K) and enable assistant actions (Waves F/I); Wave C is deliberately the shell + CRUD loop.

## 3. Tests and gate

| Gate                                                                                                                                                                                                 | Result |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `decision-studio.spec.ts` (nav → Decisions tab, three regions visible, create via explorer → DEC-001 + workbench choice, edit title + Save → "version 2" confirmation, history shows v2 updated) | pass   |
| Typecheck 21/21; web build                                                                                                                                                                           | pass   |

## 4. Honest deferrals

Assistant actions are disabled placeholders until Waves F/G/I/L wire their endpoints. Explorer grouping is status-only in Wave C; category/owner filters and chronology polish arrive with the repository wave (3.11.5). No alternatives editing UI yet (read-out only; Wave G). No keyboard shortcuts/presentation mode in this studio (3.9.20 patterns not copied until the blueprint asks).
