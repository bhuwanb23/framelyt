# 13 — Roadmaps Studio (IDE section "Roadmaps")

_Source: `components/ide/roadmaps/*` (19 files) · root `roadmaps-workspace.tsx`_

## Purpose

Planning surface for roadmaps and their items: hierarchy, scheduling,
dependencies, capacity, prioritization, risk, scenarios, lifecycle —
with graph/Gantt visualization and export/sharing.

## Layout zones (three columns)

1. **Roadmap explorer**: search box + new-roadmap title input; roadmap list.
2. **Roadmap items**: item list; new-item form (title / type / parent).
3. **Roadmap item editor**: title, status, priority, dates, links.

Plus view switcher (graph / Gantt / static views) above the work area.

## Component inventory (`components/ide/roadmaps/`)

| File                                                     | Role                                   |
| -------------------------------------------------------- | -------------------------------------- |
| `roadmaps-workspace.tsx`                                 | Three-column shell                     |
| `roadmaps-creation-panel.tsx`                            | Roadmap creation                       |
| `roadmaps-views-panel.tsx` / `roadmaps-static-views.tsx` | View configuration & static renderings |
| `roadmaps-graph-gantt.tsx`                               | Graph/Gantt visualization              |
| `roadmaps-scheduling-panel.tsx`                          | Scheduling (dates, sequencing)         |
| `roadmaps-milestone-panel.tsx`                           | Milestones & readiness                 |
| `roadmaps-dependencies-panel.tsx`                        | Item dependencies                      |
| `roadmaps-item-links-panel.tsx`                          | Links to requirements/decisions/tasks  |
| `roadmaps-capacity-panel.tsx`                            | Capacity planning                      |
| `roadmaps-prioritization-panel.tsx`                      | Prioritization                         |
| `roadmaps-risk-panel.tsx`                                | Risks                                  |
| `roadmaps-scenarios-panel.tsx`                           | Scenarios (what-if)                    |
| `roadmaps-lifecycle-panel.tsx`                           | Lifecycle state management             |
| `roadmaps-impact-panel.tsx`                              | Impact analysis                        |
| `roadmaps-export-panel.tsx`                              | Export & sharing                       |
| `roadmaps-collaboration-panel.tsx`                       | Comments on items                      |
| `roadmaps-ai-panel.tsx` / `roadmaps-agent-panel.tsx`     | AI roadmap assistant + agent tools     |

## Interactions & data

- Client: `lib/api/roadmaps.ts`. Studio works on **Roadmap entities**;
  `ROADMAP`-type _artifacts_ open the generic editor (known gap,
  doc 22).
- Scheduling changes recompute dependent dates; scenarios branch the
  plan without touching the committed roadmap.

## States

- Empty roadmap: creation emphasis. Scenario mode clearly badged as
  non-committed. Dependency cycles surface as validation errors.

## Redesign direction

- The Gantt/graph is the hero: full-width timeline with swimlanes,
  milestone diamonds, dependency arrows, today-line. Explorer +
  editor become slim left/right rails that collapse in focus mode.
- Scenario switching needs an obvious visual delta (ghost bars).

## As built — visual replacement wave (2026-12-31)

- **Frame:** explorer, planning items, and item editor render as token
  cards (`panelStyle`/`inputStyle` now use `--outline-variant` and
  `--surface-container-lowest`); selected roadmap/item rows use
  `secondary-container`; Create/Add/Save are primary token buttons and
  the Presentation toggle is a token chip. All aria-labels preserved.
- **Panels (18):** inline CSS-var styles converged on the semantic
  tokens — `var(--border)` → `var(--outline-variant)` (38 spots),
  `var(--muted)` → `var(--on-surface-variant)` (74), hard-coded
  `#dc2626` → `var(--error)` (13), and the gantt's `var(--accent)`
  fallback → `var(--primary)`.
- **Data colors kept:** SVG fills that encode meaning (status/category
  coding in gantt and static views) intentionally stay as-is; only
  theme chrome colors were tokenized.
