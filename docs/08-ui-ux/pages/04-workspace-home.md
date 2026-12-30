# 04 — Workspace home (`/workspace/[workspaceId]`)

_Source: `apps/web/src/app/workspace/[workspaceId]/page.tsx` · `components/ide/workspace-shell.tsx` (Overview stack)_

## Purpose

Workspace-level dashboard. Renders the same **Overview panels** as the
IDE's Overview section (doc 06) but with **no project preselected**:
the most recently opened project is auto-picked so creates land
somewhere sensible. This is also where users create the first project
and then enter the IDE.

## Layout zones

1. **Site header** (shared layout).
2. **Overview stack** (`WorkspaceShell`), in order:
   - **Projects** — create project ("new project name" + create),
     per-project status, archive/restore, open-in-IDE affordance.
   - **Product Brain** — entity create (type picker: Insight,
     Requirement, Decision, Metric, Feature…) + entity list.
   - **Artifacts** — artifact create (title/content) + list.
   - **Knowledge search** — workspace search box + hits.
   - **AI context** — build a context pack from a prompt.
   - **Agent run** — ask the agent (prompt → run/result).
   - **Approvals** — approval requests with note + approve/reject/
     revise actions (self-approval restrictions apply server-side).

## Key flows

- Create project → appears in Projects panel → "open IDE" link routes
  to `/workspace/[ws]/projects/[pr]` (doc 05).
- Approvals inbox actions resolve agent-proposed changes without
  opening the IDE.
- Knowledge search hits route into the owning project/IDE tab.

## Data

Workspace hooks: `use-ide-projects`, `use-ide-brain`,
`use-ide-artifacts`, `use-ide-approvals`, `use-ide-knowledge`
(see map doc §9). All project-scoped panels bind to the auto-picked
project; switching project re-binds the stack.

## States

- No project yet: brain/artifact panels show create-first-project
  guidance. Loading skeletons per panel. Outsider (non-member) → 404.

## Redesign direction

- Promote to a true dashboard: left column = projects rail, main =
  activity/approvals/analytics-summary widgets, right = AI context +
  knowledge. The stacked-panel list is the main thing to fix — it is
  currently a vertical form stack with equal visual weight for
  everything.
- Keep the exact form labels ("new project name") or migrate tests.

## Accessibility

Each panel is a labelled `section`; approval actions need clear
button names ("Approve <title>"), destructive actions confirm.

## As built — Wave 2 redesign (2026-12-30, from `prototype_ui/html/workspace_home.html`)

`WorkspaceShell` (`components/ide/workspace-shell.tsx`) is now the
prototype 3-column dashboard; hooks/handlers and all labels/ids/button
texts preserved (see plan §4 contracts). `/workspace/[workspaceId]`
wraps it in the shared `AppFrame`; inside the IDE Overview tab the same
component stacks to one column below `lg`.

- **Header strip:** real workspace name (`GET /workspaces/:id`) + Active/
  Archived badge, "{Role} · Auto-bound to {selected project}", Switch
  Project (focuses the brain-project select), Open IDE (selected
  non-archived project only).
- **Left — Projects:** count, create form (`new-project`, "Create
  project"), selectable project cards (name button selects the
  brain-context project; selected = secondary-container), status pills,
  Open IDE + Activate/Pause/Archive/Restore preserved.
- **Center:** real KPI widgets (Brain Entities/Artifacts/Approvals
  pending counts); Approvals panel with note+Refresh, diff previews and
  all state-gated actions preserved; Product Brain (project select kept,
  entity form contracts preserved, type chips + status/version rows);
  Artifacts (create contracts preserved, FileText rows).
- **Right:** Knowledge search (input id `workspace-search-input` =
  AppFrame ⌘K target; "Search query" label preserved), AI context
  (textarea, "Build context", real sources — prototype's fake file chips
  dropped), Agent run (CSS orb thumb replaces external photo, fake model
  chip dropped, "Run Ask" preserved, result box).
- Verified by `tests/e2e/workspace-redesign.spec.ts` + smoke +
  workspace-ops + document flows (IDE Overview context).

## Fix pass (2026-12-30)

- **Route gate:** the home route now goes through
  `WorkspaceHomeFrame` (`components/workspace/workspace-home-frame.tsx`),
  which owns the single `GET /workspaces/:id` fetch: 401 → shared
  sign-in gate, 404 → not-found gate, other failures → dashboard with
  inline panel errors (unchanged). The fetched workspace feeds the
  rail's "Current workspace" label and the header strip (one fetch).
- **Selection persistence:** picking a project (card or Brain select)
  writes `LAST_PROJECT_KEY(workspaceId)`, so reload keeps the
  Brain/Artifacts context (previously only the IDE preselect read it).
- **Form stacking:** Projects create form stacks (full-width input +
  button — no more truncated placeholder at rail width); Brain and
  Artifacts forms stack full-width with right-aligned submit buttons.
- **Approvals empty state:** dashed-border box (copy preserved).
- **IDE context:** new `showHeaderStrip` prop (default `true`); the IDE
  project page passes `false` so Overview doesn't duplicate workspace
  context, and the strip's workspace fetch is skipped there.
- Verified by `tests/e2e/redesign-fixes.spec.ts` (gates, persistence,
  contextual rail) + smoke/workspace-ops/document flows.
