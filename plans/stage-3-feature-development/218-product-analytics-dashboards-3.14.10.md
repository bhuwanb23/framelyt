# 218 — Product Analytics Dashboards (3.14.10)

Status: Completed (slice 3.14.1–3.14.12, Wave 9 of 12)
Tracker: row `3.14.10` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Context7 (`user-context7`): resolved Recharts (`/websites/recharts_github_io`) and verified LineChart/BarChart composition (ResponsiveContainer, dataKey series, XAxis/YAxis/CartesianGrid/Tooltip/Legend) before installing `recharts` into `@onesource/web` (no chart library existed in the workspace).
- Serena (`user-serena`): diagnostics `{}` on service/mappers/panel.
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (38)`; logs `brag-output\work\req314-w9-*`.

## §1 Verdict

Dashboard widgets display consistent metric results and communicate data periods and definitions: every widget card shows its metric definition, KPI cards name the latest period, and charts render the same typed-query series the API returns.

## §2 Design

- Shared: `dashboardWidgetSchema` (KPI_CARD/LINE_CHART/BAR_CHART/TABLE, ≤12 widgets, unique ids), create/update (version-checked)/DTO contracts, `DASHBOARD_TEMPLATES` (Product Overview, Activation, Engagement) + `instantiateDashboardTemplate` matching widgets by metric `key` (missing metrics skipped; null when nothing instantiates).
- Storage/API: `AnalyticsDashboard` side table (migration `20261226171200`); `POST/GET/PATCH /projects/:id/analytics/dashboards[/:dashboardId]` — member writes, viewer reads, widget metricIds validated in-project, optimistic version concurrency (409 stale), audits `dashboard.created/updated`.
- UI: Dashboards panel — dashboard selector, template buttons, widget grid (KPI Card / Recharts Line+Bar with per-segment series / Table, all fed by typed `queryMetric` calls), builder (title + widget metric/kind/title/segmentBy, add-then-save create-or-update). Panels render full-width below the explorer grid (Wave 8 layout lesson).

## §3 Gates

| Gate                               | Result                                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared build + units               | pass; analytics tests 38/38 (widget validation, template instantiation)                                                                                                                                 |
| Typecheck                          | 21/21                                                                                                                                                                                                   |
| Builds api+web                     | pass                                                                                                                                                                                                    |
| E2E `analytics-dashboards.spec.ts` | 1 passed on second run (CRUD + 409 stale + 400 unknown metric; KPI 30 + "Latest period 2026-01-03"; Recharts surfaces via role=application after fixing a Legend strict-mode selector; UI builder save) |
| Serena diagnostics                 | `{}`                                                                                                                                                                                                    |

## §4 Deferrals

- Drag-and-drop widget layout, dashboard sharing/export, goal-progress and experiment-summary widget kinds: deferred (funnel/cohort widget kinds arrive with their engines in Waves 10–11).
- Dashboard templates instantiate only widgets whose metric keys exist; seeding demo metrics is out of scope.
