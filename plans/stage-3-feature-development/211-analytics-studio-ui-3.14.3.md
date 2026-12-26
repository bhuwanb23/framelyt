# 211 — Analytics Studio UI (3.14.3)

Status: Completed (slice 3.14.1–3.14.12, Wave 2 of 12)
Tracker: row `3.14.3` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): `get_diagnostics_for_file` clean `{}` on workspace/editor-area/client after fixing one `CreateMetricInput` output-type diagnostic (defaulted fields are required in the inferred type — passed explicitly).
- Headroom (`user-headroom`): 0 compressions / 0 saved this wave (small payloads carried directly).
- RTK: `rtk vitest run` collapsed shared output; full logs in `brag-output\work\req314-w2-*`.

## §1 Verdict

The IDE Analytics section is a working studio shell: users navigate metrics, inspect definitions, create metrics, and record manual measurements without leaving the IDE. Blueprint §7 regions (explorer / workbench / assistant / data activity) are all present; non-Metrics explorer entries are honest placeholders filled by later waves.

## §2 Design

- Mount: `Analytics` already existed in sidebar `SECTIONS` and explorer `ENTITY_GROUPS` (METRIC); [editor-area.tsx](../../apps/web/src/components/ide/editor/editor-area.tsx) gained an `Analytics` branch rendering `AnalyticsWorkspace` (replacing the "arrives with its own phase" placeholder).
- Client: [lib/api/analytics.ts](../../apps/web/src/lib/api/analytics.ts) — list/create/get metrics, versions, measurements, data sources via `apiFetch`.
- Workspace ([analytics-workspace.tsx](../../apps/web/src/components/ide/analytics/analytics-workspace.tsx)): left explorer (blueprint section list + live metric list), center workbench (selected-metric definition summary, create-metric form with key/name/definition/category/aggregation/grain/unit, record-measurement form with datetime-local period start + `k=v` dimensions parser, measurements table), right assistant region (stub copy pointing at 3.14.17), bottom data activity (data-source list + add form).
- All controls carry exact accessible labels (E2E-safe against substring traps).

## §3 Gates

| Gate                       | Result                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Builds api+web (turbo)     | 8/8 tasks successful                                                                                       |
| E2E `analytics-ui.spec.ts` | 1 passed (regions visible, metric created via UI, measurement 42 persisted via API check, outsider denied) |
| Serena diagnostics         | `{}` on all touched files                                                                                  |

## §4 Deferrals

- Definition builder/templates/version compare — Wave 3 (3.14.4).
- AI assistant region is a labeled stub until 3.14.17.
