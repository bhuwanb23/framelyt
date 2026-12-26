# 215 — Data Quality & Validation (3.14.7)

Status: Completed (slice 3.14.1–3.14.12, Wave 6 of 12)
Tracker: row `3.14.7` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics clean on service/panel/shared (one unused-param hint in the Wave 4 parser helper renamed `_name`).
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (24)`; logs `brag-output\work\req314-w6-*`.

## §1 Verdict

Known defects are detected and displayed next to the metric instead of producing convincing-but-misleading numbers: missing periods, duplicate rows, invalid values, and staleness roll up into a deterministic quality score and status (`OK` / `WARNINGS` / `EMPTY`) via API and studio panel.

## §2 Design

- Pure evaluator `evaluateMetricDataQuality` in shared (deterministic for dataset + injected `now`): coverage over the expected period range (per-grain UTC period math — `periodStartOf`, `addGrainPeriods`, `grainPeriodsBetween`, exported for reuse by calculation/query waves), largest gap run, duplicate groups/rows by period+dimensions key, invalid-value count, freshness (`FRESH` ≤2 periods old, else `STALE`). Score = coverage×60 + freshness(40/10/0) − duplicate/invalid penalties, clamped [0,100].
- API: `GET /projects/:id/metrics/:metricId/quality?from&to` (optional window) over up to 5000 measurements.
- UI: Data quality panel ("Load data quality" → status/score, coverage, missing periods with dates, duplicates, freshness).

## §3 Gates

| Gate                            | Result                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Shared build + units            | pass; analytics tests 24/24 (gap/dup/stale seeded case, OK case, EMPTY + window case, period-math cases)     |
| Typecheck                       | 21/21                                                                                                        |
| Builds api+web                  | pass                                                                                                         |
| E2E `analytics-quality.spec.ts` | 1 passed (API WARNINGS with missing 2026-01-02 + duplicateRows 1; panel shows WARNINGS / Missing periods: 1) |
| Serena diagnostics              | clean                                                                                                        |

## §4 Deferrals

- Schema-drift and volume-anomaly checks: need multi-import schema history; deferred beyond this slice.
- Quality influence on downstream results (exclusion explanations) lands with the query engine (Wave 8).
