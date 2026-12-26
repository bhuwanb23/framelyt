# 219 — Product Analytics Funnels & Conversion (3.14.11)

Status: Completed (slice 3.14.1–3.14.12, Wave 10 of 12)
Tracker: row `3.14.11` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): `get_diagnostics_for_file {} `on `funnel-panel.tsx` after fix; symbol-guided edits in shared/service/controller/web.
  10|- Headroom (`user-headroom`): 0 saved this wave (payloads small).
- RTK: shared tests `PASS (42)`; logs `brag-output\work\req314-w10-*`.

## §1 Verdict

Ordered funnels compute correctly over event measurements: subjects are chained strictly in step order within the conversion window, out-of-order and expired subjects drop off, and UNIQUE_SUBJECT counts never double-count subject activity.

## §2 Design

- Shared (appended to `analytics.ts`): `funnelCountingModeSchema` (UNIQUE_SUBJECT/EVENT_COUNT), `funnelStepSchema` (key+event, unique events), `funnelQueryInputSchema`/`funnelAnalysisSpecSchema` (+metricId), conversion window 1–365 days (default 30), subject/event dimension names.
- Pure executor `executeFunnel`: subject enters at first step-1 event; each next step takes the first matching event at/after the previous match and within entry+window; UNIQUE_SUBJECT counts 1/subject/step; EVENT_COUNT sums value weights at/after previous match for chain-reached subjects; median time-to-convert (hours); overall conversion null when nobody entered.
- API: `POST /projects/:id/metrics/:metricId/funnel` (viewer), FUNNEL saved-analysis validation on create, `runAnalysis` dispatches QUERY|FUNNEL (others 409) with audit.
- UI: `funnel-panel.tsx` full-width below dashboard grid — steps textarea (one event per line), window days, counting mode, result table (Step/Count/From previous/Drop-off), overall %, median hours.

## §3 Gates

| Gate                                  | Result                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Shared build + units                  | pass; analytics tests 42/42 (controlled fixture [5,2,1], overall 0.2, median 48h; EVENT_COUNT weights; spec validation) |
| 30                                    |                                                                                                                         | Typecheck | 21/21 |
| Builds api+web                        | pass                                                                                                                    |
| E2E `analytics-funnels.spec.ts`       | 1 passed (counts [4,2,1], conversions 0.5/0.5, overall 0.25, duplicate steps 400, saved FUNNEL run, UI overall 25%)     |
| E2E `analytics-query.spec.ts` (rerun) | 1 passed (non-executable example now ENGAGEMENT; exact label after dashboard "Widget segment by" collision)             |
| Serena diagnostics                    | `{}`                                                                                                                    |

## §4 Deferrals

- Windowed/offline steps beyond the single conversion window, segment-breakdown funnels, and funnel dashboard widgets: deferred.
- EVENT_COUNT weights come from measurement values; raw volume reconciliation is 3.14.13+ segmentation territory.
