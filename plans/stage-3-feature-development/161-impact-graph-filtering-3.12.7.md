# 161 — Graph Filtering & Search (Stage 3.12.7)

Follows doc 160. Spec source: `docs/plans/stage_3.12.md` section 12.

## Server-side filters (`apps/api/src/graph/graph-query.service.ts`)

`applyNodeFilters` extends the 3.12.3 query endpoints (`GET /projects/:id/graph`, `GET /entities/:id/graph/expand`) with three more dimensions, applied over the capped projection before pagination:

- **`q` text search**: case-insensitive substring over node titles (`graphSearchQuerySchema`: trimmed, 1–200 chars).
- **`stale=true`**: only nodes whose DTO `stale` flag is set (incident STALE edge or DRAFT status, from 3.12.2).
- **`hasEvidence=true/false`**: nodes with `evidenceCount > 0` (or `= 0`), evidence counted from `SourceReference` rows.
- **Focused subgraph**: `centers=<entityId,...>` restricts the view to the centers plus neighbors within `depth` hops (edge-retaining BFS over the filtered edge set); `graph-counts` reports it as a centered view. On expand, the center node is always retained even when `q`/filters would drop it.

Bool params use the plain `z.enum(["true","false"])` schema (`graphBoolQuerySchema`) — the transform-based variant breaks `ZodValidationPipe<T>` generics; the controller maps to boolean. Bogus values (`stale=yes`) → 400.

## UI (`graph-explorer.tsx` filter toolbar)

- Toolbar (`graph-filter-toolbar`): debounced (300 ms) search input (`graph-filter-search`), kind select (`graph-filter-kind`), stale-only (`graph-filter-stale`) and has-evidence (`graph-filter-evidence`) checkboxes, focused-subgraph toggle (`graph-filter-focused`, centers on the current selection), and Clear (`graph-filter-clear`).
- Search-to-node: a unique title match auto-selects the node in the inspector.
- Filter state is component state synced to fetches only — IDE tabs are context state, so there is no URL param to sync (documented, no fake URL handling).
- Every filter change re-queries the server (no client-side-only filtering of a stale projection).

## Verification

- Unit (`graph-contracts.test.ts`, 27 tests): filter/search semantics over a fixture graph — kind/type combos, stale + evidence flags, `q` matching. Green.
- API `Subphase 3.12.7` (`main.test.ts`): search hits by title substring, stale-only returns exactly the STALE-incident node, evidence filter splits 4-node fixture 2/2, bogus bool 400, expand retains center under non-matching `q`. Green.
- E2E (`impact-graph.spec.ts` extended): search "integration" → 1 node; Clear → 4 nodes; stale-only → empty state (fixture has no STALE edges); select decision + focused-subgraph → "centered view"; uncheck → 4 nodes. Green (web rebuilt first).
