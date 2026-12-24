# 162 — Relationship Traceability (Stage 3.12.8)

Follows doc 161. Spec source: `docs/plans/stage_3.12.md` section 13 (from line 495).

## Path-finding API (`GET /entities/:id/graph/path?toId=&types=&maxDepth=`)

- **BFS over the relationships store**, both directions, cycle-safe via a visited set; depth capped at `MAX_GRAPH_DEPTH` (10), node budget `MAX_GRAPH_NODES`. Implemented as `findTracePath` on `GraphProjectionService` (mirrors the 3.12.3 neighborhood traversal guards and reuses its entity loader/authz), exposed through `GraphQueryService.getTracePath`.
- Each hop records `via` (relationship type), `edgeId`, and traversal `direction` — `OUT` follows source→target, `IN` walks an edge backwards — so requirement→task→decision lineages read correctly in either direction.
- **Evidence per hop**: the hop entity's `SourceReference` rows (source location, excerpt, verification status; capped at 5/hop). A hop with none is flagged `missingEvidence: true` — the incomplete-traceability marker from the spec acceptance gate, no second query needed.
- `types=` restricts traversed edge types; `maxDepth=` shrinks the budget. No path within budget → `{found:false, hops:[]}` (200, not an error). Self-path → single origin hop.
- Cross-project from/to → 400; outsider/unknown entity → 404 (existing authorization pattern). Missing `toId` → 400 via `graphPathTargetQuerySchema`.

## UI (Trace mode, `graph-explorer.tsx`)

- From/To selects (`graph-trace-from`/`graph-trace-to`) populated from the current projection; opening Trace mode defaults From to the inspector selection. "Find path" runs the query.
- The canvas now renders alongside the trace panel (mode panels no longer replace it): path edges get the `graph-edge-trace` class + violet stroke, path nodes `graph-node-trace` (`projectionToFlow` highlight parameter). Leaving Trace mode clears the highlight.
- Per-hop list (`graph-trace-hop`): title/kind (click selects the node in the inspector), `via` type + upstream/downstream direction, evidence source locations with excerpts, or an amber "no evidence attached" marker (`graph-trace-missing`). No path → `graph-trace-none` explains the gap.

## Housekeeping

- Deleted stray compiled siblings `graph-flow.js`/`graph-layout.js` in `components/ide/graph/` (leftover tsc emit): extensionless imports resolved the stale `.js` over the `.ts` source in vitest (and possibly the web bundle), silently masking source edits.

## Verification

- Unit (`graph-contracts.test.ts`, 32 tests): BFS over an in-memory `@onesource/database` fake — shortest-path preference, IN/OUT hop directions, per-hop evidence, cycle safety (BLOCKS back-edge), no-path, self-path, type/depth filters, cross-project rejection; trace schema strictness; `projectionToFlow` highlight marking. Green.
- API `Subphase 3.12.8` (`main.test.ts`): full evidence chain (task→requirement→decision→goal with BLOCKS filtered by type), shortcut shortest path, reverse IN walk, type/depth no-path, self/disconnected paths, cross-project 400, outsider 404. Green.
- E2E (`impact-graph.spec.ts`): Trace mode panel, requirement→decision path renders 2 hops, 1 highlighted edge, missing-evidence markers. Green.
