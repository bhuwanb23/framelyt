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
