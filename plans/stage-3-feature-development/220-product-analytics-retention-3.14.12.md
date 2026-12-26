# 220 — Product Analytics Retention & Cohorts (3.14.12)

Status: Completed (slice 3.14.1–3.14.12, Wave 11 of 12)
Tracker: row `3.14.12` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `retention-panel.tsx` and `analytics.service.ts`; symbol-guided reuse of funnel patterns (`executeFunnelForProject`, `runAnalysis` dispatch).
  10|- Headroom (`user-headroom`): 0 saved this wave (payloads small).
- RTK: shared tests `PASS (47)`; logs `brag-output\work\req314-w11-*`.
- Note: full typecheck initially crashed (exit 134) under turbo parallelism with ~47 stray node processes; killing stale turbo/next/tsc processes, then 21/21 clean.

## §1 Verdict

Retention calculations handle cohort entry dates, incomplete periods, and returning users: cohort entry is each subject's first period (optionally gated by a cohort-entry event), returning subjects count after gaps, and trailing cells beyond observed data are flagged incomplete with null rates. Classic and rolling retention remain separate, explicitly labelled calculations per blueprint §16 — never combined.

## §2 Design

- Shared: `retentionModeSchema` (CLASSIC/ROLLING), `retentionQueryInputSchema`/`retentionAnalysisSpecSchema` (grain override, subject/event dimensions, optional `cohortEvent`, `maxPeriods` 1–104 default 12, from/to), result DTOs (cohorts with age cells: retained/rate/complete), pure `executeRetention` over activity rows.
- Executor rules: bucket by grain (`periodStartOf`/`addGrainPeriods`/`grainPeriodsBetween`); CLASSIC counts activity in exactly cohort+age, ROLLING counts activity at/after cohort+age; completeness = period ≤ last observed period (extended `to` horizons emit flagged incomplete cells).
- API: `POST /projects/:id/metrics/:metricId/retention` (viewer; grain defaults to metric's), RETENTION saved-analysis validation on create, `runAnalysis` dispatches QUERY|FUNNEL|RETENTION with audit.
- UI: `retention-panel.tsx` full-width below FunnelPanel — mode select with definition caption, grain override, optional cohort-entry event, cohort table (cohort/size/+age % cells, "incomplete" for flagged cells).

## §3 Gates

| Gate                              | Result                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared build + units              | pass; analytics tests 47/47 (classic [3,2,0,1] + returning user, rolling divergence, incomplete trailing cells, cohortEvent gating, strict spec) |
| 30                                |                                                                                                                                                  | Typecheck | 21/21 (after stray-process cleanup; see MCP evidence) |
| Builds api+web                    | pass                                                                                                                                             |
| E2E `analytics-retention.spec.ts` | 1 passed (classic/rolling cells, incomplete flag via extended `to`, 400 bad mode, saved RETENTION run, UI 66.7% cell)                            |
| Serena diagnostics                | `{}`                                                                                                                                             |

## §4 Deferrals

- Signup/feature-adoption cohort sources are data shapes (cohortEvent covers first-use/feature entry); dedicated signup-source plumbing belongs with 3.14.13 adoption.
- Cohort comparison views and heatmap rendering: deferred (table now; charts can reuse dashboard widgets later).
- Segmented retention (3.14.14) deferred to next slice.
