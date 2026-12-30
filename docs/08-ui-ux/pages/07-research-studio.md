# 07 — Research Studio (IDE section "Research")

_Source: `components/ide/research/*` · entry also via `research:<sessionId>` tabs_

## Purpose

Evidence-driven research workbench: pose a question, capture sources
with trust grading, compare sources, synthesize findings with
verification, and branch/compare investigations.

## Layout zones

- **Research navigator** (left): session title + research **question**,
  capability picker, scope fields (geographic / industry / time
  horizon), scope boundaries, create-session form, session list.
- **Workbench** (center): active session title; **capture source from
  URL** (URL input + trust picker); source list with filters (kind /
  trust / title / URL / publisher); **source comparison** view;
  findings/evidence flow.
- **Compare investigations**: session A vs session B side by side.

## Component inventory (`components/ide/research/`)

| File                           | Role                                                        |
| ------------------------------ | ----------------------------------------------------------- |
| `research-workspace.tsx`       | Navigator + workbench shell (also renders `research:` tabs) |
| `research-agent-panel.tsx`     | Agent-assisted research runs                                |
| `artifacts-panel.tsx`          | Research artifacts produced by a session                    |
| `branches-panel.tsx`           | Investigation branches                                      |
| `critic-panel.tsx`             | Critic challenges against findings                          |
| `verification-panel.tsx`       | Claim verification results                                  |
| `reports-panel.tsx`            | Synthesis reports                                           |
| `monitors-panel.tsx`           | Continuous monitors on topics/sources                       |
| `execution-activity-panel.tsx` | Run/activity log for the session                            |
| `research-format.tsx`          | Formatting helpers (dates, trust labels)                    |

## Interactions & data

- Clients: `lib/api/research.ts`, `lib/api/research-extensions.ts`.
- Capture-from-URL fetches and stores a source with provenance
  (URL, publisher, captured-at, trust grade); filters narrow the list.
- Compare mode is read-only juxtaposition of two sessions.

## States

- Empty session: capture-first guidance. Source fetch failures show
  inline errors (never silent drops). Verification states per claim:
  supported / unsupported / stale.

## Redesign direction

- Evidence-first layout: sources as rich cards (favicon/domain, trust
  badge, snippet), findings column with inline citations that
  highlight the source on hover, critic/verification as right-rail
  "confidence" stack. Compare mode → split view with diff highlights.
- Trust grades need a consistent visual language (color + label, not
  color alone).

## As built — studios wave (2026-12-30)

Visual convergence (no behavior/contract changes):

- Session header is now a card (title + subtitle + Compare toggle);
  error/notice use error/success container tokens.
- Navigator, workbench, and Compare panels share the panel token
  (`rounded-xl border-outline-variant bg-surface-container-lowest
shadow-sm`); compare selects/buttons tokenized.
- All neutral/red/amber palette classes tokenized across the 3,030-line
  workspace monolith and its 8 sub-panels (primary buttons, error/warning
  text, semantic status badges in `STATUS_STYLE`).
- Verified by `tests/e2e/studios-redesign.spec.ts` + research-*
  regressions; screenshots `brag-output/work/studio-research-*.png`.
