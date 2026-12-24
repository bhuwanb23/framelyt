# 172 — Graph Freshness & Sync (Stage 3.12.18)

Follows doc 171. Spec source: `docs/plans/stage_3.12.md` section 23.

## Version source (documented deviation, same audit basis as 171)

The plan assumed a per-project projection version derived from the outbox sequence. Audit (171) proved no outbox events exist for entity/relationship mutations, so the version is the project-scoped `ChangeRecord` count (`ENTITY` + `RELATIONSHIP` subjects) plus the latest change timestamp — the same audit trail history replays. This needs **no invalidation hooks** on the mutation paths: `ProductBrainService` and `RelationshipsService` already write exactly one change record per recorded operation (`updateEntity`/`archiveEntity`/relationship create-remove; no-op updates write none), so the version advances once per real graph change and read-only polls never duplicate nodes or bump the version.

## Backend

- `GraphHistoryService.getFreshness(userId, projectId)` → `GraphFreshness { projectId, version, latestChangeAt, checkedAt }` (`GET /projects/:id/graph/freshness`). Access-gated via `assertProjectAccess`.

## UI

- Every canonical `load()` now also fetches freshness and records the loaded version (`loadedVersionRef`); scenario/history projection swaps bypass `load()` so they never corrupt the comparison.
- Background checks every 30s and on window focus compare the server version to the loaded version. On mismatch a **stale banner** (`graph-stale-banner`) appears — the canvas is never silently presented as current — with a **Refresh graph** button (`graph-stale-refresh`) that reloads the projection while preserving the selected node (selection state is untouched by `load()`). Successful refresh re-baselines the loaded version and clears the banner.
- A sync-diagnostics `<details>` popover (`graph-freshness-info`) shows loaded vs server version, latest change time, and check time.

## Verification

- Unit (`graph-contracts.test.ts`, 61 tests): freshness schema (version 0 + nullable latest, positive version, negative rejected). Green.
- API `Subphase 3.12.18` (`main.test.ts`): fresh project → version 0 / `latestChangeAt` null; three domain-style change records → version 3 with exact `latestChangeAt`; repeat reads idempotent (still 3); canonical graph node ids unique (2 seeded, no duplicates); outsider blocked. Green. (Freshness-after-proposal-apply is covered by the same mechanism: apply writes ChangeRecords via the domain services — asserted in 3.12.16 — and the Wave E gate re-checks the version after an apply.)
- E2E (`impact-graph.spec.ts` tail): sync diagnostics visible after load; an in-page `PATCH /entities/:id` title change (real domain write → ChangeRecord) + window-focus event raises the stale banner; **Refresh graph** clears it and the canvas node shows the new title. Green at the Wave E gate run.
