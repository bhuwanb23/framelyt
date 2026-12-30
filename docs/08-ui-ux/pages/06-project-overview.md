# 06 — Project Overview (IDE section "Overview")

_Source: `components/ide/workspace-shell.tsx` · also the whole of doc 04_

## Purpose

The default IDE tab and the workspace home share this stack: project
lifecycle, Product Brain capture, artifacts, knowledge search, AI
context/agent run, and the approvals inbox. It is the "control panel"
you land on.

## Layout zones (current — vertical panel stack)

1. **Projects** — create project ("new project name" + create);
   per-project status chips, archive/restore.
2. **Product Brain** — create entity by type (Insight, Requirement,
   Decision, Metric, Feature, …) with title/body; entity list for
   the active project.
3. **Artifacts** — create artifact (title/content); artifact list.
4. **Knowledge search** — workspace-wide search box + hit list.
5. **AI context** — prompt → context pack preview.
6. **Agent run** — prompt → run with result.
7. **Approvals** — pending approval requests; note field +
   Approve / Reject / Revise actions.

## Interactions & data

- Hooks: `use-ide-projects`, `use-ide-brain`, `use-ide-artifacts`,
  `use-ide-approvals`, `use-ide-knowledge`, `use-ide-assistant`.
- Approvals: self-approval blocked server-side when the workspace
  restricts it; actions are optimistic with 409-safe retries.
- Entity/artifact creation here is the fallback path when the
  dedicated studio forms (docs 12–17) are not used.

## States

- **Empty project**: brain/artifact panels show create-first guidance.
- **Loading**: per-panel skeletons. **Error**: panel-level alert
  (`role="alert"`), other panels stay usable.

## Redesign direction

- Convert the stack into a dashboard grid: Projects rail (left),
  Approvals + Activity (center, attention-first), Brain/Artifacts/
  Search/AI (right column cards). Approvals should be visually first
  when non-empty (they are the only actionable queue here).
- Add project health summary (open decisions, pending reviews,
  active experiments) fed by existing APIs — no new backend needed.
- Keep section landmarks; upgrade forms to floating-label inputs with
  inline validation but preserve test-driving labels.
