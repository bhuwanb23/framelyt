# 210 — Product Analytics Architecture & Data Model (3.14.1+3.14.2)

Status: Completed (slice 3.14.1–3.14.12, Wave 1 of 12; resumed from commit `97726f8`)
Tracker: rows `3.14.1`, `3.14.2` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): symbol/outline navigation for presentations patterns; `get_diagnostics_for_file` returned `{}` on `analytics.controller.ts`, `analytics.service.ts`, `analytics.ts`, `app.module.ts`.
- Headroom (`user-headroom`): `headroom_stats` callable at session start (0 compressions / 0 saved — payloads stayed small); proxy-unreachable warning cosmetic for stdio.
- RTK explicit-prefix: `rtk gain` 113 commands, 124.7K saved / 99.4% (global counter; "No hook installed" expected under explicit-prefix setup).

## §1 Verdict

Foundation slice is live end-to-end: versioned metric definitions (with immutable history), manual measurements, and data-source registration over the hybrid METRIC ProductEntity model, with additive-only payload changes so pre-3.14 metric rows and presentation METRIC elements keep working.

## §2 Design

- Shared (`packages/shared/src/analytics.ts`): strict DTOs/inputs for metrics, versions, measurements, data sources/imports, analyses, experiments, outcome reviews, learnings, alert rules. Leaf enums live in `product-brain.ts` (cycle-safe) and are re-exported.
- `metricPayloadSchema` extended additively (all new fields optional): `key` slug, category, numerator/denominator definitions, aggregation, time grain, timezone, population, missing-data behavior, source kind, dependencies, `definitionVersion`.
- Barrel-collision fix: ideation already exports `CreateExperimentInput`/`ExperimentStatus`; analytics equivalents renamed to `CreateAnalyticsExperimentInput`/`AnalyticsExperimentStatus` (TS2308 caught by shared build).
- Prisma side tables (loose ids, no relations by design): `AnalyticsMetricVersion` (unique metric+version), `MetricMeasurement`, `AnalyticsDataSource`, `AnalyticsDataImport`, `AnalyticsAnalysis`, `AnalyticsExperiment` (unique project+key), `AnalyticsExperimentResult`, `AnalyticsOutcomeReview`, `ProductLearning`, `AnalyticsAlertRule`. Hand-written migration `20261226170000_stage314_analytics_foundation`, applied to dev.db.
- API (`apps/api/src/analytics/`): `AnalyticsService` — create writes METRIC row + version-1 snapshot + `metric.created` audit; update is version-checked and definition-bearing changes (definition/numerator/denominator/aggregation/grain/timezone/population/missing-data) bump `definitionVersion` and append a new version row, never rewriting history; 256KB payload cap; member role for writes, viewer reads. Routes: `POST/GET/PATCH /projects/:id/metrics[/:metricId]`, `GET .../versions`, `POST/GET .../measurements`, `POST/GET /projects/:id/analytics/data-sources`.

## §3 Gates

| Gate                                 | Result                     |
| ------------------------------------ | -------------------------- |
| Shared build                         | pass (after TS2308 rename) |
| Shared units `analytics.test.ts`     | 12/12 pass                 |
| Typecheck (turbo)                    | 21/21 pass                 |
| Serena diagnostics (4 touched files) | `{}` each                  |

## §4 Deferrals

- Studio UI, definition builder, import/connectors, quality, calculation/query engines, dashboards, funnels, retention — Waves 2–11 of this slice.
- Experiments/outcomes/learnings/alerts: contracts only this wave; services in 3.14.13+ slice.
