# 177 — Graph Hardening: Security, Performance & Reliability (Stage 3.12.23)

Follows doc 176. Spec source: `docs/plans/stage_3.12.md` section 28.

## Backend hardening (`graph-projection.service.ts`)

- **Bounded traversal + wall-clock budget**: neighborhood BFS and trace-path
  BFS already cap at `MAX_GRAPH_NODES=500` / `MAX_GRAPH_DEPTH=10` (shared
  constants, re-audited — they remain the caps). New
  `GRAPH_TRAVERSAL_BUDGET_MS` (env, default 3000ms, above the spec's 2s
  five-hop p95 target): exceeding it stops expansion with
  `truncated=true` (neighborhood) or reports no path (trace) — graceful
  degradation instead of a hung request.
- **Projection cache with 3.12.18 invalidation**: whole-project projections
  are cached per project (single-flight promise, so concurrent identical
  requests dedupe into one computation; failures are evicted, never
  cached). Validity key = the freshness version (`ChangeRecord`
  ENTITY+RELATIONSHIP count + latest timestamp) — the same source history
  replay and stale detection already trust, so any domain mutation busts
  the cache exactly once per recorded operation. Authorization runs
  **before** cache lookup, so cached payloads can never leak to outsiders.
- **Event dedupe**: graph reads emit no events (3.12.17 audit); the
  single-flight cache is the dedupe mechanism for concurrent identical
  reads. Stale-projection detection remains the 3.12.18 polling banner.

## Opt-in benchmark (`apps/api/src/graph-benchmark.test.ts`, env-gated)

Skipped unless `GRAPH_BENCH=1`. Seeds `perf.db`
(`prisma db push` with `DATABASE_URL=file:./perf.db`), then times, per
dataset: the exact projection queries (entities `take 501` + relationships
among capped ids), extended `analyzeGraph` on the 500-node cap, 500-node
`diffProjections`, and an in-memory level-BFS replica (depth 5). Results
(median of 3, this machine, 2026-12-24; full JSON in
`brag-output/work/graph-benchmark.json`):

| Dataset         | Nodes  | Edges   | Projection queries | Analyze (500 cap) | Diff (500) | BFS depth-5 replica |
| --------------- | ------ | ------- | ------------------ | ----------------- | ---------- | ------------------- |
| small-100       | 100    | 400     | 7ms                | 1ms               | 0ms        | 0ms                 |
| medium-1k       | 1,000  | 4,000   | 72ms               | 1ms               | 0ms        | 0ms                 |
| large-10k       | 10,000 | 40,000  | 222ms              | 3ms               | 1ms        | 0ms                 |
| dense-100k-rels | 2,500  | 100,000 | 420ms              | 3ms               | 1ms        | 0ms                 |

Against spec targets: neighborhood-class queries <300ms ✓ at 10k scale
(222ms); the 100k-relationship whole-projection query shape (fetch capped
entities + all edges among them, before the cache) measures 420ms — the
3.12.23 cache serves repeat reads from memory after the first, and the
500-node cap bounds the payload. Diff <1s ✓ (≤1ms), local filter <200ms ✓
(unit guard), impact-after-analysis <300ms ✓ (≤3ms). Full HTTP p95
requires a deployed server and is not claimed here. (Generator note:
sequential-LCG edge generation starves/lattices — replaced with a coprime
stride construction; both failure modes were hit and fixed during the run.)

## Verification

- Unit (`graph-contracts.test.ts`, 76 tests): 500-node diff exact counts
  (added 5 / removed 10 nodes, modified 5, status changes 2, edges
  removed 12 / added 5) under the 1s budget; extended analysis over 500
  nodes <1s; lens filter over 500 nodes <200ms with exact visible count.
  Green.
- API `Subphase 3.12.23` (`main.test.ts`): owner reads the seeded graph
  twice (identical bodies — cache hit), then an **outsider sweep over all
  24 graph routes** (project graph, expand, path, analysis, health, impact,
  scenario simulate, compare, proposal create/list/get/submit/approve/
  reject/cancel/apply, history, freshness, entity timeline, ask ×2,
  suggestions + accept/reject) with valid bodies — every route answers
  401/403/404 and no response contains the seeded secret titles. Finally a
  domain rename via the API (ChangeRecord) busts the cache: the next read
  shows the new title and not the old. Green.
- Benchmark run green (83s wall incl. seeding 152,500 edges; datasets
  cleaned up afterwards).
