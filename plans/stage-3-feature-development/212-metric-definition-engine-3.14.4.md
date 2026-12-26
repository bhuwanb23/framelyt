# 212 — Metric Definition Engine (3.14.4)

Status: Completed (slice 3.14.1–3.14.12, Wave 3 of 12)
Tracker: row `3.14.4` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on service/panel/workspace/shared after two fixes — local type imports for `MetricCategory`/`MetricAggregation`, and nullable update fields.
- Headroom (`user-headroom`): 0 saved this wave (small payloads).
- RTK: shared tests collapsed (`PASS (15)`); detached logs `brag-output\work\req314-w3-*`.

## §1 Verdict

Definitions are explicit and machine-checked: every metric can be scored for completeness, dependencies are validated server-side (unknown ids, self-reference, and cycles are rejected with 400s), ten category templates seed the builder, and the builder panel edits definition-bearing fields through the version-checked PATCH with a version-compare view.

## §2 Design

- Shared pure engine in [analytics.ts](../../packages/shared/src/analytics.ts): `METRIC_TEMPLATES` (one per category, `instantiateMetricTemplate`), `evaluateMetricDefinitionCompleteness` (score/missing/warnings; RATIO requires numerator+denominator), `findMetricDependencyCycle` (DFS cycle path). `updateMetricInputSchema` definition fields made nullable so the builder can clear them (service `assign` already deletes on null).
- API: `assertDependenciesValid` on create (unknown ids) and update (unknown/self/cycle on the tentative graph); `GET /projects/:id/metrics/:metricId/definition-report` returns score, missing, warnings, unknownDependencyIds, and any cycle involving the metric.
- UI: [definition-panel.tsx](../../apps/web/src/components/ide/analytics/definition-panel.tsx) — templates row (fills create form), builder fields (definition/numerator/denominator/population/timezone/aggregation/grain/missing-data/unit), Save definition, Load definition report, version A/B compare table.

## §3 Gates

| Gate                               | Result                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Shared build + units               | pass; analytics tests 15/15                                                                                         |
| Typecheck                          | 21/21                                                                                                               |
| Builds api+web                     | pass                                                                                                                |
| E2E `analytics-definition.spec.ts` | 1 passed (unknown dep 400, cycle 400 with message, self-dep 400, report endpoint, panel save → definitionVersion 2) |
| Serena diagnostics                 | `{}`                                                                                                                |

## §4 Deferrals

- Determinism acceptance (same definition+dataset ⇒ identical results) is proven at the calculation engine in Wave 7 (3.14.8) with seeded fixtures.
- Owner field: blueprint lists Owner in definition requirements; no owner column exists on METRIC payload — deferred to a later slice (createdBy remains the actor of record).
