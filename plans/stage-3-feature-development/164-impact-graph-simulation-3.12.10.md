# 164 — Impact Analysis Visualization: Simulated Change Consequences (Stage 3.12.10)

Follows doc 163. Spec source: `docs/plans/stage_3.12.md` sections 1 + 15.

## Backend (`POST /entities/:id/graph/impact`, read-only)

- Body `{changeType: REMOVE|UPDATE|ARCHIVE, maxDepth?}` (default depth 3, parity with `ImpactService.analyse()`). `@HttpCode(200)` — a simulation creates nothing.
- `simulateImpact` fetches the authorized depth-bounded neighborhood projection, then `computeImpact` (pure, `graph-impact.ts`) BFS-walks both directions and reports the affected set with reasons:
  - `depth` (hop distance), `direct` (depth 1), `viaTypes` (relationship types along the shortest causal path), `reason` text.
  - **Certainty honesty**: `CONFIRMED` only for direct neighbors reached over a SUPPORTED edge; every transitive consequence is `INFERRED` (the same "certain is always false" stance as the changes impact service).
  - `affectedEdgeIds` are the causal parent edges; `staleEdgeIds` subset those with STALE verification — the `GraphImpactReport` mirrors the RoadmapImpactPreview affected/stale shapes.
- **No writes**: the endpoint only reads projections. Proposed-change/stub application stays deferred to 3.12.15+ (next batch).

## UI (inspector "Simulate change")

- Entry point sits in the entity inspector: change-type select (Remove/Update/Archive), **Simulate** button, and — once a report exists — **Clear simulation**.
- The report panel lists affected nodes with kind, depth, direct/transitive, certainty, and the reason string; clicking a node selects it in the inspector. Affected edges/nodes highlight on the canvas via the shared trace-style highlight.
- Simulation is an overlay only: the projection is never mutated, and Clear (or selecting another entity) removes the panel and highlight, returning the graph to its pre-simulation state.

## Verification

- Unit (`graph-contracts.test.ts`, 38 tests): transitive affected set over the WhatsApp fixture (2 direct / 2 transitive), CONFIRMED only on the SUPPORTED direct edge, inferred-only beyond depth 1, causal edge + stale-edge lists, isolated entity → empty, UPDATE shape parity. Green.
- API `Subphase 3.12.10` (`main.test.ts`): REMOVE report exact depths/certainties/via-chains, `maxDepth=1` restricts to direct, relationship count + entity status unchanged after simulation (no-write assertion), invalid changeType 400, outsider/unknown 404. Green.
- E2E (`impact-graph.spec.ts`): simulate on the seeded requirement lists 3 affected nodes; Clear removes the panel and the 4-node graph is untouched. Green.
