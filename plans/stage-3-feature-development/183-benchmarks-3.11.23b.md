# 183 — Wave K2: Performance Benchmarks vs §27 p95 Targets (3.11.23 part 2)

Status: COMPLETE 2026-12-24. Blueprint §27 targets (stage_3.11.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.23 (K2).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `find_referencing_symbols`
  on hot query paths (listDecisions/evidenceCounts) before indexing
  decisions; no index changes needed (see §3).
- Headroom (`project-0-framelyt-headroom`, live): benchmark output
  (~2k tokens) routed by bounded slices instead;
  `headroom_stats` totals: 63 in / 63 out / 0 saved overall —
  NO-GO stands.

## §1 Verdict

All §27 p95 targets pass at 100 / 500 / 2000 decisions (+10,000
relationships at top size) with ≥6× headroom on every operation.
No index changes required.

## §2 Method

Script `brag-output/work/req3112-k2-bench.mjs`: seeds via Prisma
bulk inserts into a throwaway project (cleaned up after), measures
real HTTP latency (warm-up + 30 samples, nearest-rank p95) against
the fake-provider API on SQLite:

- lookup / search / history / historical retrieval / structured
  diff at each dataset size;
- impact analysis at 2000 decisions + 10k relationships (direct
  traversal shares this measurement — analyze includes traversal
  plus the AI pass, a conservative upper bound);
- CR creation (alias route) and approval processing (30 CRs
  pre-walked to READY_FOR_REVIEW, approved by reviewer).

Raw results: `brag-output/work/req3112-k2-results.json`.

## §3 Results (p95 ms vs target)

| Operation                      | Target | @100 | @500 | @2000+10k |
| ------------------------------ | ------ | ---- | ---- | --------- |
| Decision lookup                | 200    | 7.9  | 4.3  | 4.7       |
| Decision search                | 500    | 8.8  | 26.5 | 38.0      |
| Decision history               | 500    | 5.0  | 5.9  | 5.4       |
| Historical retrieval           | 2000   | 4.4  | 11.8 | 3.8       |
| Structured diff                | 1000   | 4.1  | 13.1 | 3.9       |
| Direct traversal (via analyze) | 500    | —    | —    | 82.7      |
| Impact analysis                | 1000   | —    | —    | 82.7      |
| CR creation                    | 500    | —    | —    | 20.6      |
| Approval processing            | 500    | —    | —    | 11.1      |

Observations: search is the only measurably scaling curve
(8.8→38ms — list loads ≤1000 rows + evidence counts); still 13×
under target. Impact analysis dominates (graph assembly + frozen
report write) yet holds 6× headroom. No index/query changes made.

## §4 Deferrals

- Production-DB (Postgres) numbers — SQLite/localhost only; rerun
  the same script against staging before claiming the targets in
  prod terms.
- List pagination/server-side search indexing if datasets grow
  ~10× beyond 2000 decisions (search curve above is the trigger).
- Real-provider latency (AI passes) excluded by design
  (fake provider); §29 (Wave L) measures semantic quality, not
  provider latency.
