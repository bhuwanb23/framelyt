# 167 — Graph Scenario Simulation (Stage 3.12.13)

Follows doc 166. Spec source: `docs/plans/stage_3.12.md` section 18.

## Backend (`POST /projects/:id/graph/scenarios/simulate`)

Hypothetical graph changes on a cloned projection — canonical Product Brain data is never touched:

- Shared DTOs (`graphScenarioOpSchema`, a discriminated union of 8 ops): `REMOVE_ENTITY`, `ADD_ENTITY`, `ADD_RELATIONSHIP`, `REMOVE_RELATIONSHIP`, `DELAY_MILESTONE`, `REPLACE_APPROACH`, `MODIFY_SCOPE`, `REVERSE_DECISION`. Node/edge DTOs gained an optional `hypothetical` flag (present only in scenario results).
- `applyScenarioOps` (new pure `graph-scenarios.ts`) clones the full-project projection, applies each op in order, and recalculates structural impacts via the existing `computeImpact` (pre-op state for removals/modifications, so "who would be affected" is answered correctly). The input projection is never mutated.
- `GraphQueryService.simulateScenario` reuses the projection service (outsider 404), applies the ops, and returns `{ projection, appliedOps, impacts }`. Scenarios are stateless — they exist only in the response and client state, so discarding one cannot affect approved information.

## UI (Scenario mode in `graph-explorer.tsx`)

- New "Scenario" mode tab with an op-builder panel: pick an operation type, optionally a title/delay, add ops targeting the selected node (add-entity and the delay/title variants work off the same inputs), remove ops from the list, then **Run scenario**.
- Running swaps the canvas to the alternative projection and lists applied-op summaries plus per-op impact totals. **Discard scenario** restores the stashed canonical projection exactly.

## Verification

- Unit (`graph-contracts.test.ts`, 51 tests total): every op type on a fixture projection (remove drops incident edges + reports direct impact, reverse-decision clears both edges, add marks `hypothetical` and dedupes edges, remove-relationship/delay/replace/modify patch the clone), base-projection immutability, schema validation. Green.
- API `Subphase 3.12.13` (`main.test.ts`): `REMOVE_ENTITY` on the requirement returns a projection without it and an impact of 1 direct / 2 total, the canonical `GET /graph` node set is identical afterwards, `ADD_ENTITY` carries `hypothetical: true`, outsider → 404, empty operations → 400. Green.
- E2E (`impact-graph.spec.ts` tail): Scenario mode removes the requirement hypothetically (canvas 4 → 3 nodes, applied-op listed), discard restores 4 nodes. Green.
