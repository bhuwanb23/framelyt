# 216 — Metrics Calculation Engine (3.14.8)

Status: Completed (slice 3.14.1–3.14.12, Wave 7 of 12)
Tracker: row `3.14.8` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on service/panel/shared; a missing local `MetricMissingData` type import and an EXCLUDE-policy bug (gap emitted as null instead of skipped) were caught by build + seeded tests and fixed.
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (32)`; logs `brag-output\work\req314-w7-*`.

## §1 Verdict

The deterministic acceptance gate holds: the blueprint's worked example (320 ÷ 1000 = 0.32) and every aggregation reproduce exactly across repeated calls and shuffled inputs, including empty datasets, zero denominators, non-finite rows, and all four missing-data policies.

## §2 Design

- Pure engine in shared ([analytics.ts](../../packages/shared/src/analytics.ts)): `calculateMetricValue` (SUM/COUNT/AVERAGE/MIN/MAX/LAST/RATIO/PCT_CHANGE; empty SUM/COUNT ⇒ 0, others ⇒ null; RATIO prefers explicit numerator/denominator sums with zero-denominator ⇒ null+flag, falls back to averaging stored ratios; PCT_CHANGE over last two period totals; non-finite rows excluded+counted; 10-decimal rounding; `calculationVersion: 1` stamped on results), `calculateMetricSeries` (grain-bucketed aggregation + EXCLUDE/ZERO/CARRY_FORWARD/NULL gap policies), `calculateRollingAverage`.
- API: `POST /projects/:id/metrics/:metricId/calculate` (optional window), `GET .../series?from&to`; metric without aggregation defaults to SUM (documented).
- UI: Calculation panel — latest value headline + trailing series table.

## §3 Gates

| Gate                                | Result                                                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared build + units                | pass; analytics tests 32/32 (blueprint 0.32 fixture, all aggregations, empty policy, zero-denominator, fallback ratio, PCT_CHANGE, determinism under shuffle, 4 gap policies, rolling average) |
| Typecheck                           | 21/21                                                                                                                                                                                          |
| Builds api+web                      | pass                                                                                                                                                                                           |
| E2E `analytics-calculation.spec.ts` | 1 passed (SUM=60 twice identical, series [10,20,30], AVERAGE-empty null, panel renders)                                                                                                        |
| Serena diagnostics                  | `{}`                                                                                                                                                                                           |

## §4 Deferrals

- Distinct counts / growth vs explicit baseline / conversion & retention as named calculations: funnels+retention waves (10–11) build those on this engine; distinct-count needs subject identifiers measurements don't carry yet.
- Timezone-aware bucketing: UTC period math this slice; metric `timezone` field is recorded and validated, bucketing in non-UTC zones deferred.
