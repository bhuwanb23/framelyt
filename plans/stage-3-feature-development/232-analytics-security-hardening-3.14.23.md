# 232 — Product Analytics Security, Performance & Reliability (3.14.23)

Status: complete (Wave 11 of the Stage 3.14.13–24 completion slice)
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.14.23

## MCP evidence

Serena `user-serena` live; bounded symbol reads. Headroom
`user-headroom` live, 0 compressions this wave. RTK explicit-prefix.

## §1 Verdict

Hardening shipped: outsider access is denied across every route added
in Waves 1–10 (verified by a 10-route sweep), CSV export is
member-gated and audited, imports are idempotent under retry, and the
blueprint §27 performance budgets (funnel/query < 5s at 10k/100k rows)
are enforced as unit-test budgets.

## §2 Design

- Idempotent import: `AnalyticsDataImport.dryRun` column (migration
  `20261226171900_stage314_import_dryrun`); a completed non-dry-run
  import with the same SHA-256 `contentHash` for the same metric is
  replayed (`deduplicated: true`, original import id, no writes,
  `measurement.import_deduplicated` audit). Interrupted-import retry
  therefore produces zero duplicate measurements.
- Authorized export: `GET /projects/:id/metrics/:metricId/export`
  (member role, audited as `metric.exported`, 10k-row cap via the
  shared calc-read path, CSV with escaped dimension JSON).
- Outsiders: `assertProjectAccess` denies non-members before any
  wave handler runs; the E2E sweep covers metrics list, export,
  report drafting, alert evaluation, learning approval, comments,
  bookmarks, notebook, inspector, and timeline.
- Performance budgets (shared unit tests, all passing well under the
  limits): UNIQUE_SUBJECT funnel over 10,000 events and segmented
  metric query over 100,000 rows, each asserted < 5s. 1M+ rows remain
  a documented scalability experiment, not a CI gate.

## §3 Privacy note (DPDP/GDPR)

Analytics here stores aggregated measurements and dimensions supplied
by the workspace. Aggregation does **not** by itself make processing
compliant: where personal data is involved, teams must still assess
applicable obligations under India's Digital Personal Data Protection
(DPDP) Act and the GDPR (lawful basis, purpose limitation, retention,
subject rights, processor terms). The built-in privacy floor
(minimum subject thresholds on segment reporting, Wave 2) reduces
re-identification risk in outputs but is not a compliance guarantee.

## §4 Gates

| Gate                                                        | Result               |
| ----------------------------------------------------------- | -------------------- |
| Shared unit tests (`analytics.test.ts`, incl. perf budgets) | 85/85 pass           |
| Typecheck (turbo, 21 tasks)                                 | 21/21                |
| API + web build                                             | pass                 |
| E2E `analytics-security.spec.ts`                            | 1/1 pass (first run) |

## §5 Deferrals

- Export UI button (the JSON-typed web client has no text-response
  path yet; the endpoint is covered by E2E).
- Query timeouts/cancellation and 1M-row scalability experiments.
