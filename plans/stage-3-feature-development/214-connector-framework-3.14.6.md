# 214 — Analytics Connector Framework (3.14.6)

Status: Completed (slice 3.14.1–3.14.12, Wave 5 of 12)
Tracker: row `3.14.6` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Context7 (`user-context7`): resolved PostHog docs (`/websites/posthog`) and verified the HogQL query API — `POST {host}/api/projects/{project_id}/query`, `Authorization: Bearer <personal_api_key>`, body `{query:{kind:"HogQLQuery",query}}`, response `{results, columns}`.
- Serena (`user-serena`): diagnostics `{}` on adapter/service/panel/workspace after removing a duplicated import my edit introduced.
- Headroom (`user-headroom`): 0 saved this wave.
- RTK: adapter unit tests `PASS (9)`; logs `brag-output\work\req314-w5-*`.

## §1 Verdict

One production connector (PostHog) is live behind the blueprint contract, and CSV/JSON import remains the credential-free path. A configured connector retrieves authorized data with source metadata preserved and credentials never exposed: config stores only the env-var name (`credentialEnvRef`); the secret resolves from server env at call time.

## §2 Design

- Adapter contract ([analytics-connector.ts](../../apps/api/src/analytics/analytics-connector.ts)): `capabilities / validateConnection / discoverDatasets / fetchRows`, registry by data-source kind (MANUAL/CSV_IMPORT return null → "not live connectors" guidance).
- PosthogConnectorAdapter (fetch injectable for tests, 15s timeout): validation pings `SELECT 1` and maps outcomes to `HEALTHY / UNCONFIGURED / UNAUTHORIZED / RATE_LIMITED / UNREACHABLE`; fetch builds a grain-bucketed HogQL event-count query (`toStartOfMonth`/`toDate`/…) over a validated ISO window (no OFFSET — personal keys reject it; window + LIMIT 50k instead); pure `mapPosthogQueryRows` maps `[bucket, value]` results.
- API: `POST .../data-sources/:id/validate`, `GET .../data-sources/:id/datasets`, `POST /projects/:id/metrics/:id/sync` — sync writes measurements with source `CONNECTOR` + dataSourceId, skips already-stored periods (idempotent re-sync), records a `MANUAL_SYNC` import row, bumps `lastSyncAt`, audits `measurement.imported`; 429 surfaces as HTTP 429, unauthorized/unconfigured as 409, upstream errors as 502.
- UI: connector panel in Data activity (source select, Validate connection with status text, dataset list, sync window → inserted/skipped counts).

## §3 Gates

| Gate                               | Result                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Adapter unit tests                 | 9/9 (row mapping, env-off UNCONFIGURED, HEALTHY + Bearer header capture, 401/429 mapping, HogQL construction, unknown dataset) |
| Typecheck                          | 21/21                                                                                                                          |
| Builds api+web                     | pass                                                                                                                           |
| E2E `analytics-connectors.spec.ts` | 1 passed (UNCONFIGURED validate, sync/datasets 409, MANUAL guidance, panel status)                                             |
| Serena diagnostics                 | `{}`                                                                                                                           |

## §4 Deferrals

- Mixpanel/Amplitude/GA4/Clarity adapters: later waves/slices per blueprint (one production connector first).
- Cursor pagination: HogQL personal-key queries reject OFFSET; time-window syncs are the incremental mechanism (capabilities report `supportsIncremental: false` honestly).
