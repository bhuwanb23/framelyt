# 157 — Graph Query & Retrieval Engine (Stage 3.12.3) + UI Shell

Follows docs 155–156. Spec source: `docs/plans/stage_3.12.md` section 8 (from line 309).

## Query service (`apps/api/src/graph/graph-query.service.ts`)

Thin authorized facade over the projection engine; owns filter/pagination semantics:

- `getProjectGraph(userId, projectId, { kinds?, types?, limit?, offset? })` — kind filter restricts nodes (+incident edges), type filter restricts edges, `offset`/`limit` window the node list; edges always restricted to the returned node set so views stay self-consistent. `truncated` is set when the engine cap bound, pagination cut nodes, or offset > 0.
- `expandNeighborhood(userId, entityId, { depth?, direction?, types?, kinds? })` — delegates to the projection engine's edge-retaining BFS (defaults: depth 2, BOTH directions).

`GraphProjectionService.projectNeighborhood` signature refactored to `(userId, entityId, GraphExpandQuery)` so HTTP handlers never fabricate an actor/project pair.

## HTTP surface (`apps/api/src/graph/graph.controller.ts`)

- `GET /api/v1/projects/:projectId/graph?kinds=CSV&types=CSV&limit=&offset=` — kinds/types validated against shared enums, limit 1..500 (`MAX_GRAPH_NODES`), offset ≥ 0; bogus values → 400 via `ZodValidationPipe` with optional-safe query schemas (`packages/shared/src/graph/core.ts`: `graphKindsQuerySchema`, `graphTypesQuerySchema`, `graphLimitQuerySchema`, `graphOffsetQuerySchema`, `graphDepthQuerySchema`).
- `GET /api/v1/entities/:id/graph/expand?depth=0..10&direction=UPSTREAM|DOWNSTREAM|BOTH&types=&kinds=` — unknown entity 404, outsider 404, viewer 200 (read-only; graph reads never write).

Authorization is unchanged from 3.12.2: `assertProjectAccess` / `assertEntityAccess` before any read.

## UI shell (this subphase)

- `apps/web/src/lib/api/graph.ts` — `getProjectGraph` / `expandGraphNeighborhood` over `apiFetch`.
- `apps/web/src/components/ide/graph/graph-explorer.tsx` — tab content with loading (`graph-loading`), error+retry (`graph-error`), empty (`graph-empty`), no-project (`graph-no-project`) states; grouped plain layout placeholder (`graph-canvas-placeholder`) listing nodes (`graph-node`, kind/depth/stale/evidence) and edges (`graph-edge`, type/provenance/STALE), plus a minimal inspector (`graph-inspector`). React Flow visualization lands in 3.12.5.
- Tab wiring: `"Graph"` added to `SECTIONS` in `left-sidebar.tsx` (opens `section:Graph` tab) and a `tab.title === "Graph"` branch in `editor-area.tsx`.

## Verification

- Unit (`graph-contracts.test.ts`, 20 total): CSV query schema parse/reject + cap bounds (limit 501 rejected, depth 11 rejected); `GraphQueryService` kind/type/pagination semantics against a fake projection engine.
- API (`Subphase 3.12.3` journey): 5-node chain fixture — kind filter exact set, type filter exact edge, pagination window + truncated flag, bogus kind/limit → 400, expand depth=1 both-directions exact neighborhood with depths, DOWNSTREAM restriction, viewer 200 on both endpoints, outsider 404, unknown entity 404. Green against test.db.
- Web build green.
