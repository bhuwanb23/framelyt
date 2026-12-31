# 15 — Decisions Studio (IDE section "Decisions")

_Source: `components/ide/decisions/*` (14 files) · root `decisions-workspace.tsx`_

## Purpose

Decision intelligence: capture decisions with evidence, detect
related/conflicting decisions, simulate outcomes, track drift, and
report — every decision linked to its evidence and follow-ups.

## Layout zones

Navigator (decision list + capture entry) + workbench (selected
decision detail with the panel stack below), in the house
two-column grammar.

## Component inventory (`components/ide/decisions/`)

| File                                                          | Role                                               |
| ------------------------------------------------------------- | -------------------------------------------------- |
| `decisions-workspace.tsx`                                     | Studio shell                                       |
| `decisions-capture-panel.tsx`                                 | Capture a decision (title/question/choice/context) |
| `decisions-detail-panel.tsx`                                  | Selected-decision detail                           |
| `decisions-evidence-panel.tsx`                                | Evidence attached to the decision                  |
| `decisions-links-panel.tsx` / `decisions-linked-panel.tsx`    | Outbound links / backlinks                         |
| `decisions-detection-panel.tsx`                               | Detection of related/conflicting decisions         |
| `decisions-drift-panel.tsx`                                   | Drift vs. original decision (context changed)      |
| `decisions-simulation-panel.tsx`                              | Outcome simulation                                 |
| `decisions-timetravel-panel.tsx`                              | Decision state at a past point                     |
| `decisions-changes-panel.tsx`                                 | Change history                                     |
| `decisions-comments-panel.tsx`                                | Discussion                                         |
| `decisions-reports-panel.tsx`                                 | Decision reports/exports                           |
| `decisions-agent-panel.tsx` / `decisions-assistant-panel.tsx` | Agent tools + assistant over decisions             |

## Interactions & data

- Decisions are `DECISION` Product-Brain entities: created here or
  via Overview → Product Brain; explorer Decisions group opens them.
- Analytics outcome reviews link back to decisions (doc 17);
  approvals may gate decision state changes.
- Collaboration stack applies per decision (doc 21).

## States

- No decision selected: capture emphasis. Drift/detection findings
  show severity + supporting evidence, never bare assertions.

## Redesign direction

- Decision record as a rich "case file": summary header (choice,
  status, date, owner), evidence rail, drift banner when context
  moved, simulation as an interactive panel. Detection matches as
  diff cards (this vs. candidate) side by side.

## As built — visual replacement wave (2026-12-31)

- **Frame:** the explorer (search, status/category filters, grouped
  register, capture form) renders as a token card via the workspace
  style consts (`--outline-variant` borders, surface-container
  backgrounds); Create decision is a primary button; register rows are
  token buttons with secondary-container selection.
- **Panels:** all 14 panels converged on the semantic tokens —
  `var(--border)` fallbacks → `--outline-variant` (23 spots),
  `var(--muted)` → `--on-surface-variant` (33), `#dc2626` → `--error`
  (8), and legacy `muted-foreground`/`destructive`/`primary-foreground`
  classes swapped (28). Panels remain stacked below the workbench row;
  behavior, landmarks, and every action are unchanged.
