# 227 — Product Analytics Decision-to-Outcome (3.14.18)

Status: Completed (completion slice 3.14.13–24, Wave 6 of 13)
Tracker: row `3.14.18` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `outcomes-panel.tsx` and `analytics.service.ts`.
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (73)`; logs `brag-output\work\req3142-w6-*`.
- Bug found by E2E: pre-existing spread collision in `fetchCalcRows`/`listMeasurements` — with both `from` and `to`, the second `periodStart` spread overwrote the first, dropping the lower bound (masked until now by in-memory re-filtering in executors). Fixed both sites; outcomes + calculation + query E2E all green after.

## §1 Verdict

Outcome reviews accurately connect recorded decisions to relevant measurements without overstating causality: decisions and metrics are validated in-project, baseline/current values come from the calculation engine, classification follows explicit targets/direction (PENDING when current data is absent, NOT_MEASURABLE without baseline/target), and every summary carries the limitation that post-decision improvement does not prove causation.

## §2 Design

- Shared (additive): verdict enum gains TARGET_ACHIEVED/TARGET_NOT_ACHIEVED/NOT_MEASURABLE/MEASUREMENT_PENDING (legacy values retained), `desiredDirection`/`targetValue`/`targetDeltaPct` on create+DTO, `limitations` on DTO, pure `classifyOutcome` (explicit target beats baseline movement; opposite baseline movement under a met target is MIXED), `outcomeAnalysisSpecSchema` = create input.
- Storage: migration `20261226171500_stage314_outcome_reviews` (direction/target/limitations columns on `analytics_outcome_reviews`).
- API: `POST/GET /projects/:id/analytics/outcomes`; `computeOutcome` (decision type-checked DECISION, metric loaded, windowed calc values, data-quality advisory in limitations); saved `OUTCOME` analyses validated at save and computed (preview, no persist) via `runAnalysis` — the last non-executable kind, so every analysis kind now runs.
- UI: `outcomes-panel.tsx` — decision ID, windows, direction, optional target; verdict/baseline→current/delta/summary/limitations + review list.
- Contract note: `analytics-query.spec.ts` 409 example replaced with malformed-OUTCOME-spec 400 assertion.

## §3 Gates

| Gate                                   | Result                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Shared build + units                   | pass; analytics tests 73/73 (classifier: pending/not-measurable/target/mixed/direction cases)                   |
| 30                                     |                                                                                                                 | Typecheck | 21/21 fresh |
| Builds api+web                         | pass                                                                                                            |
| E2E `analytics-outcomes.spec.ts`       | 1 passed (TARGET_ACHIEVED 20→30 delta 50%, 400 unknown decision, MEASUREMENT_PENDING, saved OUTCOME run, panel) |
| E2E query+calculation (rerun post-fix) | 2 passed                                                                                                        |
| Serena diagnostics                     | `{}`                                                                                                            |

## §4 Deferrals

- Confounder enumeration beyond the standing limitation + quality advisory: deferred (needs release calendar context from 3.14.21/22 timeline).
- Expected-outcome text lives in `successCriteria` free text until decisions carry structured expected outcomes.
