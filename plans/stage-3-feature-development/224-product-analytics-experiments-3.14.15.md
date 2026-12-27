# 224 — Product Analytics Experiments & Hypotheses (3.14.15)

Status: Completed (completion slice 3.14.13–24, Wave 3 of 13)
Tracker: row `3.14.15` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `experiments-panel.tsx` and `analytics.service.ts`.
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (59)`; logs `brag-output\work\req3142-w3-*`.

## §1 Verdict

Experiments preserve their predefined hypotheses, metrics, and analysis plans: creation freezes the plan (no generic update endpoint exists), lifecycle transitions are forward-only and optimistic-locked on expected status, and variant results can only be recorded against declared variants of in-project metrics. Analysis only — no feature-flag/traffic system (blueprint boundary honored).

## §2 Design

- Shared (additive): lifecycle enum completed (DRAFT→PLANNED→RUNNING→COMPLETED→ANALYZED→REVIEWED→ARCHIVED), `EXPERIMENT_TRANSITIONS` + `canTransitionExperiment`, planning fields on create/DTO (target population, control key validated ∈ variants, primary + guardrail metric ids, assignment method, planned sample size, success criteria, linked decision), transition + result-import contracts, `normalQuantile` (Acklam) and `planExperimentSampleSize` (two-proportion normal approximation) for reuse by 3.14.16.
- Storage: planning columns migration `20261226171400_stage314_experiment_plan` on `analytics_experiments`; results in existing `AnalyticsExperimentResult`.
- API: `POST/GET /projects/:id/analytics/experiments`, `GET .../:experimentId`, `POST .../:experimentId/transition` (409 illegal skip or stale expectedStatus), `POST/GET .../:experimentId/results` (400 unknown variant/metric, 409 duplicate key).
- UI: `experiments-panel.tsx` — planning form (selected metric = primary), experiment list with forward-transition actions, result recording + list.

## §3 Gates

| Gate                                | Result                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Shared build + units                | pass; analytics tests 59/59 (transition matrix, controlKey refine, quantile values, n≈2940 for 20%+3pts)                       |
| 30                                  |                                                                                                                                | Typecheck | 21/21 fresh |
| Builds api+web                      | pass                                                                                                                           |
| E2E `analytics-experiments.spec.ts` | 1 passed (409 dup key, 400 bad control/metric, 409 skip + stale, PLANNED→RUNNING, result import + 400 bad variant, panel list) |
| Serena diagnostics                  | `{}`                                                                                                                           |

## §4 Deferrals

- Statistical evaluation of results: 3.14.16 (next wave) fills `ExperimentResultDto.stats`.
- Metric-existence for primary/guardrails is checked at create; guardrail _monitoring_ belongs to alerts (3.14.20).
