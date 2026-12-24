# 168 — Graph State Comparison (Stage 3.12.14)

Follows doc 167. Spec source: `docs/plans/stage_3.12.md` section 19.

## Backend (`POST /projects/:id/graph/compare`)

Before/after visualization over any two graph states:

- State refs (`graphStateRefSchema`): `CURRENT` (live projection), `SCENARIO` (hypothetical ops applied via the 3.12.13 engine), `HISTORY` (as-of timestamp — resolves from 3.12.17; currently returns 400 by design so the schema lands once).
- `diffProjections` (new pure `graph-diff.ts`) computes the seven spec categories: added/removed/modified entities, added/removed/changed relationships, and status changes (status is also listed in `changedFields`). Modified entries carry before/after DTOs; results are id-sorted for determinism.
- Named `GraphStateDiff` in shared contracts to avoid colliding with the lean 3.12.1 interface-level `graphDiffSchema` (added/removed id lists for `ImpactGraphService.compareStates`).
- `GraphQueryService.compareGraphs` resolves both refs against one authorized base projection (outsider 404) and returns labels (`Current`/`Scenario`) plus the diff. Read-only.

## UI (Compare mode in `graph-explorer.tsx`)

- New "Compare" mode tab: pick State A and State B (Current or the Scenario-mode ops), run, and see a one-line summary (`+x −y ~z` nodes/relationships, status-change count) plus per-category lists (added/removed/modified nodes, status changes).
- Overlay toggle highlights all changed nodes/edges on the canvas via the existing impact-highlight sets; clearing the comparison clears the overlay and the panel.

## Verification

- Unit (`graph-contracts.test.ts`, 53 tests total): every diff category on a hand-built pair (title/status modification, verification-status edge change), identical states → all-zero summary, compare-result schema parse. Green.
- API `Subphase 3.12.14` (`main.test.ts`): Current vs Scenario(remove) → 1 removed node / 1 removed edge with correct labels; Current vs Current → empty diff; Current vs Scenario(modify status) → 1 modified node + 1 status change `ACTIVE → DRAFT`; HISTORY ref → 400 (until 3.12.17); outsider → 404. Green.
- E2E (`impact-graph.spec.ts` tail): rebuild scenario ops, Compare shows the summary line and exactly 1 removed node; scenario discard afterwards restores 4 canvas nodes. Green.
