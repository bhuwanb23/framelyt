# 213 — Data Import & Connection Foundation (3.14.5)

Status: Completed (slice 3.14.1–3.14.12, Wave 4 of 12)
Tracker: row `3.14.5` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on service/mappers/panel/workspace.
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (20)`; detached logs `brag-output\work\req314-w4-*`.

## §1 Verdict

A valid dataset imports reproducibly and malformed rows produce actionable per-row errors without corrupting existing measurements — the blueprint acceptance gate. Every import stores provenance: SHA-256 content hash, schema version, row counts, and the rejection report.

## §2 Design

- Pure parsers in shared (`parseMeasurementCsv`, `parseMeasurementJson`): CSV requires `period_start`+`value` headers, optional `period_end`/`numerator`/`denominator`, `dim_<name>` columns become dimensions; JSON accepts snake_case or camelCase row objects. Per-row validation (timestamps, finite numbers, end>start, ≤8 dimensions, ≤200-char values), in-file duplicate detection with correct original row numbers, 10k-row / 1MB caps. Documented limitation: quoted commas in CSV cells unsupported (use JSON).
- API: `POST /projects/:id/metrics/:metricId/import` (member) — validates optional dataSourceId, parses, writes `AnalyticsDataImport` provenance row (migrations `20261226171000` contentHash/schemaVersion/validationJson + `20261226171100` metricId), inserts accepted rows via `createMany` with source `IMPORT` unless `dryRun`; audits `measurement.imported`. `GET /projects/:id/analytics/imports?metricId=` lists provenance.
- UI: import panel (format select, dry-run toggle, content editor, result + rejection list, recent imports) mounted in the workbench; measurements refresh after a live import.

## §3 Gates

| Gate                           | Result                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared build + units           | pass; analytics tests 20/20 (parser valid/reject/duplicate/dimension-bound cases)                                                                |
| Typecheck                      | 21/21                                                                                                                                            |
| Builds api+web                 | pass                                                                                                                                             |
| E2E `analytics-import.spec.ts` | 1 passed (CSV 2 accepted / 3 rejected with rows 4,5,6; dry run stores nothing; provenance hash+schemaVersion; UI import grows measurements to 3) |
| Serena diagnostics             | `{}`                                                                                                                                             |

## §4 Deferrals

- File upload widget: paste-content entry this wave; multipart upload can reuse the same parser later.
- Schema detection/mapping UI (blueprint pipeline) beyond the documented column convention — deferred; the convention is the mapping.
