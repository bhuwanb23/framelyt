# Stage 3.5.21 — Security, Cost & Reliability (Implementation Plan)

Status: Implemented against §24 of `docs/plans/stage_3.5.md` (subphase 3.5.21), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

The runtime already enforced duration/step/source limits inline; what was missing was (a) tool-call and token budget enforcement, (b) a concurrent-run cap, (c) usage accounting, and (d) named adversarial/authz/recovery proofs for the 3.5.16–3.5.20 surface. The 2,182-line `research-engines.service.ts` is split into per-engine modules with a thin facade, behaviour preserved and proven by the unchanged 59-test engines suite.

## 2. Design

**Engines split** (`apps/api/src/research/engines/`, all ≤ 300 lines): `engine-shared.ts` (session loader with the unchanged 404/403 pattern, audit/note/id helpers, `ClaimContext`/`SourceContext`), `market-engine.service.ts`, `competitor-engine.service.ts` + `competitor-diff.ts`, `customer-engine.service.ts`, `opportunity-engine.service.ts`, `technical-engine.service.ts`, `verification-checker.ts` (pure) + `verification-engine.service.ts`, `critic-detector.ts` (pure) + `critic-engine.service.ts`. `research-engines.service.ts` (143 lines) is now a facade + barrel: all pure validators keep their historical import path and the controller dependency is unchanged.

**Budget enforcement** (`runtime/budget-enforcer.ts`, pure): one decision function with fixed priority TIME_EXHAUSTED > STEP_LIMIT > SOURCE_LIMIT > BUDGET_EXHAUSTED (tool-call/token exhaustion map to the generic budget reason — the shared enum has no finer values). Wired into `research-runtime.service.ts` `executeNextStep`, replacing the inline ternary; partial results are preserved (limit finishes the run with what was collected). `MAX_CONCURRENT_RUNS_PER_PROJECT = 5` (QUEUED + RUNNING), enforced in `ResearchService.createRun`.

**Usage accounting** (`runtime/usage-recorder.ts`, pure): counts tool-invoking steps (SEARCH/FETCH/EXTRACT/REFINE/VERIFY) and sums `detail.tokensUsed` when a step recorded it. The test provider records no tokens, so `tokensRecorded` is honestly `false` rather than inventing numbers.

## 3. Tests and gate

- `runtime/budget-enforcer.test.ts` (8): priority order, tool/token → BUDGET_EXHAUSTED, boundary semantics, concurrent cap.
- `runtime/usage-recorder.test.ts` (3): kind tallies, token summing/invalid filtering, empty run.
- `runtime/security-hardening.test.ts` (7): prompt-injection fixtures through the citation validator (hostile text stays data; fabricated citations stripped; limitation recorded when nothing valid remains); restart recovery (`deriveState` rebuilt from durable step rows, synthesized runs recognised); shared engine loader authz (outsider workspace mismatch → 404, viewer read OK / write blocked, missing session → 404). Zero unauthorized-source successes in these proofs.
- Regression: full `src/research` suite **119 tests pass** (incl. the unchanged 59 engines tests); API typecheck green; ESLint clean on all new/touched modules.
- Perf (measured here): pure validator/detector/verification suites run in tens of ms (engines suite: 59 tests / ~10–17 ms). DB-backed latency targets from the blueprint (run-create p95, plan-gen with a live provider) are **not measured in this environment** — recorded as a gap, not a pass. Cancel is a single-row update on the existing path (no polling loop to acknowledge through); sub-second acknowledgement is therefore structural but not timing-proven here.

## 4. Honest deferrals

No live-provider token accounting (usage recorder is ready for `detail.tokensUsed` when providers report it). No Redis-backed queue (runs remain synchronous step execution with durable checkpoints — recovery proven via `deriveState`). Perf/soak numbers against a live database and provider are deferred to a staging run. SSRF surface is unchanged from 3.5.6 (guarded fetch + hash dedupe; connector tests re-run green in the suite above).
