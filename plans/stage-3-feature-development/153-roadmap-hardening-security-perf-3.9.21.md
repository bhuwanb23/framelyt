# Stage 3.9.21 — Roadmap Hardening: Security, Performance, Reliability (Implementation Plan)

Status: Implemented against §25 of `docs/plans/stage_3.9.md` (subphase 3.9.21). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The authz model was already uniform (every roadmap service loads via `assertProjectAccess` with a write flag → member assert; outsider 404, viewer 403 on writes, anon 401 at the guard), so 3.9.21 is executable evidence rather than new machinery: a full actor×route matrix spec, a perf probe at blueprint scales, and reliability semantics (409 stale writes, idempotent revoke) asserted explicitly. One nuance the matrix pins down: ephemeral computes (schedule calculate, scenario simulate, prioritize preview, impact preview, agent plan/read, generate preview) are read-gated — viewers may run them (201) because they write nothing; agent `add_item` and every persisting write stay member-gated.

## 2. Design

- **Authz matrix E2E** (`roadmap-hardening.spec.ts`): owner/member/viewer/outsider/anon × 27 read routes, 7 ephemeral computes, 27 write routes (+ approval decide) across all families — CRUD, hierarchy/history, links, dependencies + analysis, prioritization, capacity plans/entries/workload, scheduling, scenarios, risks, agent run/plan, AI generate preview, templates/import/duplicate, lifecycle transitions, baselines + diff + restore, approval requests decide, shares create/list/revoke, comments/resolve, bulk update, branches, activity, export, requirement impact. Expectations: reads viewer/member 200, outsider 404, anon 401; writes viewer 403, outsider 404, anon 401, member success (201/200) asserted per route after denials pass.
- **Public exception**: `GET public/roadmaps/:token` is the sole unauthenticated surface — valid token 200 anon, garbage 404, revoked 404 (uniform). Share revoke is idempotent (second revoke succeeds).
- **Reliability**: stale-version PATCH (expectedVersion 99) → 409, never a silent overwrite; bulk skip semantics and resolve idempotency covered in 3.9.20's spec remain the per-item reliability contract.
- **Perf probe** (`brag-output/work/req39-waveo-perf.mjs`): seeds 50/200/500/2000-item roadmaps directly via Prisma (chain dependencies, APPROVED lifecycle payload), times each §25 operation over HTTP (warmup + median of 5). Results (local SQLite): GET roadmap @2000 4ms; GET items @50/@200/@500/@2000 = 12/15/15/10ms; dependency-analysis @500 21ms, @2000 22ms; schedule/calculate @500 30ms; scenarios/simulate @500 48ms; baseline diff @500 23ms; export JSON @500 22ms, @2000 25ms; PATCH item 14ms. Every target met with >6× headroom (tightest: simulate 48ms vs 3000ms) — no >2× hotspots, so no fixes in this wave.

## 3. Tests and gate

| Gate                                                                                                                                                                                                            | Result                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| E2E `roadmap-hardening.spec.ts` (full matrix above: 27 reads × 4 actors, 7 ephemeral × 4, 27 write denials × 3, 27 member successes, approval decide flow, public share exception lifecycle, stale-version 409) | pass                                         |
| Perf probe medians vs §25 targets (all ≤48ms vs 300ms–10s targets)                                                                                                                                              | pass — no hotspots >2×                       |
| Typecheck 21/21 (unchanged surface this wave: spec + probe only)                                                                                                                                                | pass (carried; final regression re-verifies) |

## 4. Honest deferrals

Perf numbers are local-SQLite medians on a developer machine, not production/CI percentiles — they prove algorithmic headroom at 2000 items, not hosted latency; no load/soak testing, no concurrent-writer contention test beyond optimistic-concurrency 409s. The matrix asserts status-code authorization classes, not response-body field-level redaction per role (executive export projection is the field-stripping surface and is covered in 3.9.19). Rate limiting, audit-log completeness beyond activity endpoints, and backup/restore of the SQLite file are platform concerns outside the roadmap surface. Seeded perf data (4 roadmaps, ~2750 items) remains in the dev database — harmless, deletable.
