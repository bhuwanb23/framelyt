# 155 — Impact Graph Architecture (Stage 3.12.1)

Spec source: `docs/plans/stage_3.12.md` section 6 (lines 173–251). Batch scope: 3.12.1–3.12.12; 3.12.13–24 are a later batch.

## Audit findings (3.12.1.1) — reuse, do not rebuild

| Existing piece                                                                                                                                                | Location                                                                                      | Graph reuse                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RelationshipsService.walk()` BFS (MAX_DEPTH=10, cycle-safe, ARCHIVED-skipping, optional type filter) + `trace`, `dependencies`, `dependents`, `createsCycle` | `apps/api/src/relationships/relationships.service.ts`                                         | Traversal core. `walk` returns nodes only (edges discarded), so the graph query engine (3.12.3) implements an edge-retaining BFS mirroring its guards, rather than calling the private method. |
| Relationship contracts (9 types: SUPPORTED_BY…REFERENCES), `TraceNode`, `EntityTrace`                                                                         | `packages/shared/src/relationships.ts`                                                        | Edge type vocabulary + trace shapes for 3.12.8 paths.                                                                                                                                          |
| Product Brain entities (15 kinds: PRODUCT…ROADMAP_ITEM), sources/provenance, statuses (DRAFT/ACTIVE/ARCHIVED)                                                 | `packages/shared/src/product-brain.ts`, `apps/api/src/product-brain/product-brain.service.ts` | Canonical node identity/kind/status; evidence refs per hop in 3.12.8.                                                                                                                          |
| Change Engine `ImpactService.analyse()`                                                                                                                       | `apps/api/src/changes/impact.service.ts`                                                      | 3.12.9 dependency analysis composes this; 3.12.10 impact payloads extend its output into graph shape.                                                                                          |
| Roadmap impact preview DTOs (stale links, affected items/milestones)                                                                                          | `packages/shared/src/roadmaps/impact.ts`                                                      | Shape reference for `GraphImpactResult` enrichment in 3.12.10.                                                                                                                                 |
| Task dependency-graph endpoint                                                                                                                                | `apps/api/src/tasks/tasks.controller.ts` (`GET projects/:projectId/tasks/dependency-graph`)   | Node/edge naming alignment for task-kind nodes.                                                                                                                                                |
| AuthorizationService (outsider 404 / viewer read-only) + error envelope                                                                                       | `apps/api/src/auth` (3.10.23 sweep)                                                           | All graph endpoints authorize by project scope before any read.                                                                                                                                |
| Hand-rolled canvas (viewport/hooks, structured diagram)                                                                                                       | `apps/web/src/components/ide/canvas/`                                                         | Viewport interaction patterns for 3.12.6; renderer itself is React Flow per spec (3.12.5 installs `@xyflow/react` + `elkjs`).                                                                  |

## Graph boundaries (3.12.1.2)

Graph layer owns: projections, visualization settings, graph filters, saved graph views, impact highlighting, navigation state.
Product Brain owns: canonical entities, canonical relationships, entity versions, source provenance.
Consequence: **no new tables in 3.12.1–6** — the graph is a projection over the existing `relationship` store + product entities. No Neo4j (spec section 4); SQLite remains authoritative in this deployment.

## Service contracts (3.12.1.3) — `packages/shared/src/graph/core.ts`

- `ImpactGraphService` interface: `getNeighborhood`, `findPaths`, `analyzeImpact`, `compareStates` (3.12.14, next batch), `getHistoricalGraph` (3.12.17, next batch).
- Every request carries `GraphActorContext { userId, projectId }` — authorization scope is part of the contract, not an afterthought.
- Traversal budgets mirror the relationships engine: `MAX_GRAPH_DEPTH = 10`, `DEFAULT_GRAPH_DEPTH = 2`, plus `MAX_GRAPH_NODES = 500` projection cap.
- Lean DTOs now (`GraphNodeDto`, `GraphEdgeDto` with CONFIRMED/INFERRED provenance, `GraphProjection` with `truncated` flag); enrichment (staleness, evidence refs, scores) lands with its consuming subphase (3.12.2/3.12.9/3.12.10).
- Naming: graph impact types are `graphImpactRequestSchema` / `GraphImpactRequest` / `GraphImpactChangeType` because `changes.ts` already exports `impactRequestSchema` (TS2308 ambiguity resolved by scoping, not by pinning).

## Graph events (3.12.1.4)

Catalogue `GRAPH_EVENT_TYPES`: `graph.view.created`, `graph.view.updated`, `graph.analysis.started`, `graph.analysis.completed`, `graph.analysis.failed`, `graph.projection.invalidated`. Canonical entity/relationship changes continue on existing domain events; these six describe the projection layer only.

## Acceptance gate

Architecture uses the existing Product Brain as authoritative source and exposes consistent, permission-aware query contracts. Verified by `apps/api/src/graph-contracts.test.ts` (11 tests): event catalogue exactness, depth budgets, kind reuse (15 Product Brain kinds), provenance vocabulary, mandatory actor context, request defaults/caps, projection DTO validation.
