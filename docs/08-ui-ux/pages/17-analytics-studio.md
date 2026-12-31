# 17 — Analytics Studio (IDE section "Analytics")

_Source: `components/ide/analytics/*` (22 files) · root `analytics-workspace.tsx`_

## Purpose

Product Analytics end-to-end (Stage 3.14): define metrics, import/
connect data, check quality, calculate, query/funnel/retention/
adoption/segment, run experiments + statistics, ask the AI agent,
review outcomes, record learnings, monitor alerts, draft cross-studio
reports, collaborate, inspect and explain — one workbench.

## Layout zones (`analytics-workspace.tsx`)

1. **Analytics explorer** (left rail, `aria-label="Analytics explorer"`):
   `nav aria-label="Analytics sections"` — section switcher;
   metric list; **Create metric** form (Metric key / name / definition /
   category / aggregation / time grain / unit…); **Measurements**
   recorder (Period start / Measurement value / Measurement dimensions).
2. **Analytics workbench** (center, `aria-label="Analytics workbench"`):
   **Selected metric** header + the mounted analysis panels below.
3. **AI analytics assistant** (right rail, `aria-label="AI analytics assistant"`):
   agent panel (doc 19 pattern, analytics-scoped).
4. **Data activity** (bottom section): data-source kind/name forms,
   import/connector status.

## Panel inventory (`components/ide/analytics/`, mounted full-width in order)

| Panel file               | Section label           | Purpose                                               |
| ------------------------ | ----------------------- | ----------------------------------------------------- |
| `definition-panel.tsx`   | —                       | Metric definition completeness/deps                   |
| `import-panel.tsx`       | —                       | CSV/JSON import (dry-run, rejections, provenance)     |
| `connector-panel.tsx`    | Data activity area      | Connector configs (PostHog etc.), sync                |
| `quality-panel.tsx`      | —                       | Data-quality report (coverage, freshness, duplicates) |
| `calc-panel.tsx`         | —                       | Deterministic calculate + series                      |
| `dashboard-panel.tsx`    | —                       | Analytics dashboards (widgets, versions)              |
| `query-panel.tsx`        | —                       | Metric query/segments/period compare                  |
| `funnel-panel.tsx`       | —                       | Funnel analysis                                       |
| `retention-panel.tsx`    | —                       | Retention/cohort analysis                             |
| `adoption-panel.tsx`     | —                       | Feature adoption & engagement                         |
| `segmentation-panel.tsx` | —                       | Saved segments, comparisons, privacy floor            |
| `experiments-panel.tsx`  | —                       | Experiment lifecycle + evaluate (verdict/CI)          |
| `agent-panel.tsx`        | AI analytics agent      | Ask questions (grounded, evidence refs)               |
| `outcomes-panel.tsx`     | —                       | Decision-to-outcome reviews                           |
| `learnings-panel.tsx`    | Product learnings       | Learning repository + due reviews                     |
| `alerts-panel.tsx`       | Monitoring alerts       | Rules, evaluate, events, acknowledge                  |
| `reports-panel.tsx`      | Cross-studio reports    | Draft doc/presentation/task artifacts                 |
| `collab-panel.tsx`       | Analytics collaboration | Comments, reviews, bookmarks, notebook                |
| `inspector-panel.tsx`    | Metric inspector        | Inspector details + chart explanation                 |
| `timeline-panel.tsx`     | Outcome timeline        | Decisions/milestones/experiments/observations         |

## Interactions & data

- Client: `lib/api/analytics.ts`. Every number traces to the shared
  calculation engine; agent answers carry evidence + limitations and are
  causally guarded ("caused" claims blocked).
- Privacy floor: segment groups below the minimum subject threshold
  are suppressed server-side.

## States

- No metric selected: explorer-only with create emphasis. Panel-level
  busy/error states; empty series render explicit "no data" copy.

## Redesign direction

- The panel stack is long — convert sections into a left section nav
  with one panel per view (already the explorer pattern), charts
  first-class (line/bar/funnel/cohort heatmap), and a persistent
  metric header (definition popover, freshness pill, owner).
- Keep landmark labels (`Analytics explorer/sections/workbench`,
  `Selected metric`, per-panel labels) — E2E depends on them.

## As built — visual replacement wave (2026-12-31)

- **Frame:** Analytics explorer, Selected metric header, and the AI
  analytics assistant rail are token cards; the explorer section chips
  and metric rows use secondary-container selection; the shared
  `inputClass`/`labelClass` consts are now full token fields.
- **Panels:** all 19 panels tokenized — 47 `var(--muted)` styles →
  `--on-surface-variant`, 21 `text-red-600` → `text-error`, 23 neutral
  primary buttons → `bg-primary text-on-primary`, and 25 bordered
  surfaces gained `border-outline-variant`.
- Chart series colors (`SERIES_COLORS`) intentionally stay hex — they
  encode data series, not theme. All computations, panels, and flows
  are unchanged.
