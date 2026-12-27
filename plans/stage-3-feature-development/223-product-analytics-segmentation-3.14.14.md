# 223 — Product Analytics Segmentation & Comparison (3.14.14)

Status: Completed (completion slice 3.14.13–24, Wave 2 of 13)
Tracker: row `3.14.14` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `segmentation-panel.tsx`, `analytics.service.ts`, mappers.
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (55)`; logs `brag-output\work\req3142-w2-*`.

## §1 Verdict

Segment calculations use consistent population definitions and respect privacy restrictions: groups below the minimum subject threshold are suppressed server-side (value withheld, warning emitted), subject overlap across groups is reported instead of silently double-counted, and saved segments restrict comparisons consistently.

## §2 Design

- Shared: `segmentDefinitionSchema` (dimension filters), saved-segment CRUD contracts (`createSegmentInputSchema`/`segmentDtoSchema`), `segmentComparisonQueryInputSchema` (population DIMENSION|NEW_VS_RETURNING, `minGroupSize` default 10, previous-period compare, optional `segmentId`), pure `executeSegmentComparison` (values via `calculateMetricValue`, equal-period-count previous window mirroring the query executor, NEW/RETURNING derived from first activity before `from`).
- Storage: `AnalyticsSegment` side table + migration `20261226171300_stage314_segments` (unique project+key).
- API: `POST/GET /projects/:id/analytics/segments` (member create, 409 duplicate key), `POST .../metrics/:metricId/segments/compare`, saved `COMPARISON` analyses validated + executed via `runAnalysis`.
- UI: `segmentation-panel.tsx` — dimension/population/min-size/previous-compare controls, save-segment form, grouped table with suppressed flags and verbatim warnings.
- Contract note: `analytics-query.spec.ts` non-executable example moved COMPARISON→EXPERIMENT (runAnalysis dispatch lands in 3.14.16).

## §3 Gates

| Gate                                  | Result                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Shared build + units                  | pass; analytics tests 55/55 (free=31, suppression at min 3, -60% previous-day delta, NEW/RETURNING derivation)     |
| 30                                    |                                                                                                                    | Typecheck | 21/21 fresh |
| Builds api+web                        | pass                                                                                                               |
| E2E `analytics-segmentation.spec.ts`  | 1 passed (groups 31/7, overlap warning, suppression, saved segment restrict, 409 dup, saved COMPARISON run, panel) |
| E2E `analytics-query.spec.ts` (rerun) | 1 passed                                                                                                           |
| Serena diagnostics                    | `{}`                                                                                                               |

## §4 Deferrals

- Segment editing/deletion and segment-overlap matrix views: deferred (create/list + restrict covers the acceptance gate).
- Custom-attribute segments are dimension filters by construction; typed segment schemas per attribute are out of scope.
