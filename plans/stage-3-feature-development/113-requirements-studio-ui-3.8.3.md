# Stage 3.8.3 — Requirements Studio UI (Implementation Plan)

Status: Implemented against §7 of `docs/plans/stage_3.8.md` (subphase 3.8.3). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound as a shell-first subphase: the Ideation workspace (3.7.3) already proved the navigator/workbench pattern inside the same IDE frame, so Wave A delivers navigation, capture, search/filter, list, and a basic detail editor — enough for a user to create, inspect, and lifecycle-move requirements without leaving the IDE (the 3.8.3 gate). The full structured editor (rich fields, inline criteria, AI actions) is 3.8.7 in Wave B; hierarchy/dependency/quality views arrive with Waves B–C rather than as empty placeholders.

## 2. Design

- **Registration:** `Requirements` was already present in the sidebar `SECTIONS` list; Wave A wires `tab.title === "Requirements"` in `editor-area.tsx` to the new `RequirementsWorkspace`, mirroring the Ideation branch.
- **Navigator** (`components/ide/requirements/requirements-workspace.tsx`): capture form (title, description, type, priority), search input + lifecycle filter (server-side via list query), requirement list showing `REQ-key`, title, lifecycle/type/priority — with empty and loading states.
- **Workbench:** detail region with key + lifecycle + version header; editable title/description/lifecycle/priority/scope/parent (parent select lists sibling requirements; server validates cycles and illegal lifecycle moves with a visible error alert). Acceptance-criteria count and origin/updated metadata shown read-only until Wave B.
- **Client:** `lib/api/requirements.ts` thin wrappers over `apiFetch`, typed from shared contracts.

## 3. Tests and gate

| Gate                                                                                  | Result |
| ------------------------------------------------------------------------------------- | ------ |
| E2E `requirements-workspace.spec.ts` (nav → create → detail → save → parent → search) | pass   |
| Web production build                                                                  | green  |

## 4. Honest deferrals

No hierarchy tree view, dependency view, quality panel, review queue, saved views, bulk selection, keyboard shortcuts, or column customization yet — each lands with its owning subphase (3.8.6–3.8.9, 3.8.15, 3.8.20) instead of shipping decorative empty views in Wave A. The parent selector is a flat dropdown until the hierarchy view (Wave B) makes it navigable.
