# 217 — Analytics Query Engine (3.14.9)

Status: Completed (slice 3.14.1–3.14.12, Wave 8 of 12)
Tracker: row `3.14.9` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on service/panel/shared. A formatter reorder of service imports was observed and handled by re-reading before editing.
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (36)`; logs `brag-output\work\req314-w8-*`.

## §1 Verdict

Queries return authorized, reproducible results and reject unsupported or unsafe operations: execution is a pure typed-spec evaluator in-process (no SQL surface anywhere), strict schemas reject unknown keys and malformed dimensions with 400s, and saved analyses re-run identically.

## §2 Design

- Shared: `metricQuerySpecSchema` (metricId, window, groupBy grain, segmentBy slug, dimension filters ≤8×20 values, previous-period comparison flag; refine from≤to), `validateMetricQuerySpec`, pure `executeMetricQuery` — segmentation with a 50-segment cap + deterministic "(other)" lump, dimension filters, inclusive-period-count comparison windows (off-by-one caught by seeded tests and fixed in executor + fetch bound), series via the calculation engine.
- API: `POST /projects/:id/metrics/query` (ad-hoc), `POST/GET /projects/:id/analytics/analyses` (QUERY specs validated + metric existence checked at save), `POST .../analyses/:id/run` (non-QUERY kinds → 409 until their waves); runs audit `analysis.completed`; viewer read, member save.
- UI: Query panel (window/segment/compare controls, run, save with title, saved list with re-run). Layout note: the panel initially sat inside the center workbench column where the stretched AI-assistant aside intercepted pointer events at the test viewport; it now renders full-width below the explorer/workbench/assistant grid (plus `overflow-x-hidden`/`min-w-0` hardening).

## §3 Gates

| Gate                          | Result                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared build + units          | pass; analytics tests 36/36 (segmentation, filters+window, comparison window, unsafe-spec rejection)                                                                        |
| Typecheck                     | 21/21                                                                                                                                                                       |
| Builds api+web                | pass                                                                                                                                                                        |
| E2E `analytics-query.spec.ts` | 1 passed on third run after layout fix (segmented pro=[10,20], filtered query, 400s on bad segmentBy/unknown key, saved run, FUNNEL 409, outsider denied, panel save+rerun) |
| Serena diagnostics            | `{}`                                                                                                                                                                        |

## §4 Deferrals

- FUNNEL/RETENTION/ENGAGEMENT/COMPARISON/EXPERIMENT/OUTCOME analysis runners: Waves 10–12 + next slice; saved rows of those kinds already persist.
- Query history beyond audit events: deferred.
