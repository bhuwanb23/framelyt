# 12 — Requirements Studio (IDE section "Requirements")

_Source: `components/ide/requirements/*` (21 files) · root `requirements-workspace.tsx`_

## Purpose

The requirements system of record: capture, decompose, relate,
quality-check, prioritize, review, baseline, and export requirements
with full traceability.

## Layout zones

- **Navigator** (`aria-label="Requirements navigator"`): new-requirement
  form (capture/generate), requirement list (`aria-label="Requirement list"`),
  saved filters entry.
- **Workbench** (`aria-label="Requirements workbench"`): selected
  requirement detail + the panel stack below.

## Component inventory (`components/ide/requirements/`)

| File                                    | Role                                             |
| --------------------------------------- | ------------------------------------------------ |
| `requirements-workspace.tsx`            | Navigator + workbench shell                      |
| `requirements-editor-panel.tsx`         | Requirement detail editor                        |
| `requirements-capture-panel.tsx`        | Capture / AI-generate requirements               |
| `requirements-hierarchy-panel.tsx`      | Parent/child decomposition tree                  |
| `requirements-dependencies-panel.tsx`   | Dependency graph/list                            |
| `requirements-traceability-panel.tsx`   | Traceability matrix (req ↔ design/test/decision) |
| `requirements-quality-panel.tsx`        | Quality analysis (clarity, completeness…)        |
| `requirements-prioritization-panel.tsx` | Prioritization scoring/ranking                   |
| `requirements-impact-panel.tsx`         | Change impact analysis                           |
| `requirements-review-panel.tsx`         | Review workflow for a requirement                |
| `requirements-branches-panel.tsx`       | Requirement branches                             |
| `requirements-baseline-panel.tsx`       | Baselines (frozen snapshots)                     |
| `requirements-history-panel.tsx`        | Version history                                  |
| `requirements-comments-panel.tsx`       | Discussion on the requirement                    |
| `requirements-dedupe-panel.tsx`         | Duplicate/conflict scan results                  |
| `requirements-scope-warnings-panel.tsx` | Scope-creep warnings                             |
| `requirements-bulk-panel.tsx`           | Bulk operations                                  |
| `requirements-export-panel.tsx`         | Export (formats, scope)                          |
| `requirements-saved-filters-panel.tsx`  | Saved filter sets                                |
| `requirements-agent-panel.tsx`          | Agent tools over requirements                    |

## Interactions & data

- Client: `lib/api/requirements.ts`. Entity tabs for the selected
  requirement get the full collaboration stack (doc 21).
- Quality + dedupe + scope warnings are computed analyses shown as
  actionable findings, not just scores.

## States

- No selection: workbench empty state. Analysis panels show
  running/stale states when underlying data changed since compute.

## Redesign direction

- Navigator → true list-detail app: sticky filter bar, density
  toggle, status/priority chips. Workbench → tabbed inspector
  (Detail · Hierarchy · Dependencies · Traceability · Quality ·
  History) instead of a long panel scroll. Traceability matrix is
  the signature view — give it a full-bleed mode.
- Keep landmark labels (`Requirements workspace/navigator/workbench`,
  `Requirement list`) for tests/a11y.
