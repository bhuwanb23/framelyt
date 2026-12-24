# 156 — Graph Projection Data Model (Stage 3.12.2)

Follows doc 155 (architecture/audit). Spec source: `docs/plans/stage_3.12.md` section 7 (from line 252).

## Visual DTOs (enriched in `packages/shared/src/graph/core.ts`)

- `GraphNodeDto`: `id`, `kind` (Product Brain kinds), `title`, `status`, BFS `depth`, `stale`, `evidenceCount`.
  - `stale` is deterministic and projection-local: true when any incident recorded relationship has `verificationStatus = STALE`, or the entity itself is `DRAFT`.
  - `evidenceCount` = number of attached `SourceReference` rows (Product Brain provenance), loaded via Prisma `_count`.
- `GraphEdgeDto`: `id`, `sourceId`, `targetId`, `type` (9 relationship types), `provenance` (CONFIRMED/INFERRED), `verificationStatus` (SUPPORTED/UNVERIFIED/CONTRADICTED/STALE).
  - 3.12.2 emits only `CONFIRMED` edges (recorded relationships). `INFERRED` is reserved for derived links introduced by 3.12.9/3.12.12 — the vocabulary exists now so consumers do not need a contract change later.
- `GraphProjection` (= `GraphViewDto` alias): `centerId`, `nodes`, `edges`, `truncated` (true when the 500-node cap stopped collection).

## Projection Engine (`apps/api/src/graph/graph-projection.service.ts`)

- `projectProjectGraph(userId, projectId)`: `assertProjectAccess` → all non-ARCHIVED project entities (newest-updated first, capped at `MAX_GRAPH_NODES` with `truncated` set when the cap binds) + recorded relationships with both ends in the included set.
- `projectNeighborhood(userId, NeighborhoodRequest)`: edge-retaining BFS mirroring `RelationshipsService.walk` guards (depth cap `MAX_GRAPH_DEPTH=10`, cycle-safe seen-set, ARCHIVED skip) — `walk` itself cannot be reused because it discards edges and node evidence counts. Direction (UPSTREAM/DOWNSTREAM/BOTH), relationship-type filter, and kind filter (applied at assembly; traversal continues through filtered kinds, center always kept).
- `assemble()` is the pure rows→DTO mapping (staleness propagation, kind filtering, dangling-edge drop), unit-tested directly.

## API

`GET /api/v1/projects/:projectId/graph` → `GraphProjection` (member read; outsider 404 via workspace assertion). Filtered/expand queries arrive in 3.12.3 on top of the same engine.

## Verification

- Unit: `apps/api/src/graph-contracts.test.ts` — DTO invariants (11) + `assemble` behavior (3): kind/depth/evidence mapping, STALE-edge and DRAFT staleness, CONFIRMED provenance passthrough, kind-filter exclusion with center retention, dangling-edge drop. 14/14 green.
- API: `Subphase 3.12.2` journey in `main.test.ts` — WhatsApp-style fixture (REQUIREMENT→DECISION→METRIC STALE chain + DRAFT task), exact node/edge/staleness/evidence assertions, empty-project empty view, outsider 404. Green against test.db.
