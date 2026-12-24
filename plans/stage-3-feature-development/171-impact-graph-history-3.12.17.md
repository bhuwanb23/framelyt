# 171 — Graph History / Time Travel (Stage 3.12.17)

Follows doc 170. Spec source: `docs/plans/stage_3.12.md` section 22.

## Audit finding: no outbox events for the graph (documented deviation)

The plan assumed `OutboxEvent` carries `product_entity.*` / `relationship.*` payloads. Audit proved otherwise: `EventsService.emit` is called only by the artifacts store; `ProductBrainService` and `RelationshipsService` never emit. The replay source that actually exists is `ChangeRecord` — both domain services write a field-diff record (title/status/payload before-after, relationship create/delete field sets) on every mutation.

Reconstruction is therefore hybrid over ChangeRecord + timestamps: start from current `ProductEntity` / `Relationship` rows, undo every record newer than the as-of time (title/status before-values, `payload.*` path replay), include entities by `createdAt`, drop/restore by `archivedAt`, and resurrect relationships deleted after the as-of time from their deletion records. No migration, no writes.

## Backend

- `GraphHistoryService` (`graph-history.service.ts`): `getHistoryAt(userId, projectId, atIso)` (invalid timestamp → 400) and `getEntityTimeline` (synthetic CREATED entry + one UPDATED entry per ENTITY ChangeRecord). Pure reconstruction core `reconstructGraphAsOf(rows, records, at)` is exported for unit tests.
- `GET /projects/:id/graph/history?at=<ISO>` → `GraphHistoryResult { at, projection, completeness, supersededEntityIds }`. All history nodes/edges carry `historical: true`; nodes/edges changed after `at` carry `superseded: true` (new optional DTO flags, backward-compatible). Edges deleted after `at` are reconstructed with `verificationStatus: "UNVERIFIED"` (not captured by deletion records).
- Completeness metadata is honest: `entitiesExact=false` when any `payload.*` diff was replayed; `relationshipsExact=false` when any deleted edge was reconstructed; notes explain the ChangeRecord replay source and best-effort payloads.
- `GET /projects/:id/graph/history/entities/:entityId` → timeline entries `{at, kind CREATED|UPDATED, actorId, versionFrom/To, fields, reason}`.
- Compare hookup: the 3.12.14 `HISTORY` state ref (previously 400) now resolves through `GraphHistoryService` in `GraphQueryService.compareGraphs`.

## UI (History mode)

New "History" tab: datetime picker + **Load as-of graph** (stashes the canonical projection, swaps canvas to the historical one, **Back to current graph** restores), summary line (as-of time, node/edge counts, superseded count), completeness panel with notes, canvas badges (`graph-node-historical-badge` "as-of", `graph-node-superseded-badge` "superseded" — new pass-through fields in `graph-flow.ts`), selected-node change timeline panel, and Compare-mode HISTORY options in both state pickers (fed by the last loaded as-of instant via ref).

## Verification

- Unit (`graph-contracts.test.ts`, 60 tests): fixture create t1 → rename t2 → archive+unlink t3. As-of mid-t1/t2 restores original title, ACTIVE goal, and the deleted edge (UNVERIFIED + superseded), with both exactness flags false; as-of before creation is empty; as-of after t3 matches current rows with `relationshipsExact=true`; history-result schema parses. Green.
- API `Subphase 3.12.17` (`main.test.ts`): Prisma-seeded t1/t2/t3 fixture with explicit timestamps and ChangeRecords. `GET history?at=<mid>` → original title, ACTIVE goal, reconstructed deleted edge, superseded ids exact, `relationshipsExact=false`; pre-creation `at` → empty; invalid `at` → 400; timeline CREATED + title-field UPDATED; Compare CURRENT vs HISTORY@mid → `addedNodes 1 (goal), modifiedNodes 1 (requirement), addedEdges 1`; outsider blocked. The 3.12.14 journey's HISTORY assertion updated from 400 to resolution. Green.
- E2E (`impact-graph.spec.ts` tail): History mode → pick a future as-of → load → summary + completeness visible, 4 nodes → select requirement → timeline panel + entries → exit restores 4 canonical nodes. Green at the Wave E gate run.
