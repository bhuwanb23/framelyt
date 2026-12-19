# Stage 3.5 Handoff — Research Studio (3.5.1–3.5.22)

Stage 3.5 completes the Research Studio: persistent investigations with
planning, bounded autonomous execution, evidence management, five
intelligence engines, verification + critic, synthesis reports as editable
documents, Product Brain integration, research-to-artifact workflows,
continuous monitoring, human-control UX, hardening, and end-to-end
validation (Tests A–L). Per-subphase records: `plans/stage-3-feature-development/51-…67-*.md`;
progress tracker: `docs/07-development-plan/03-progress-tracker.md`.

## Architecture (3.5.16–3.5.22 additions)

- **Shared contracts** — `packages/shared/src/research/` domain modules
  (`report.ts`, `brain.ts`, `artifacts.ts`, `monitor.ts`, `branch.ts`, …)
  re-exported by the `research.ts` barrel; public surface unchanged.
- **Synthesis (3.5.16)** — `apps/api/src/research/synthesis/`: citation
  validator, templates, doc builder, report service → Document Studio
  artifacts (`POST/GET research/:id/reports`).
- **Brain (3.5.17)** — `research/brain/`: dedupe, bulk save with
  provenance, finding linking, opportunity import. No approved decisions
  are ever created by research.
- **Artifacts (3.5.18)** — `research/artifacts/`: 8 workflows staged as
  drafts with lineage (`researchSessionId`, finding/source ids).
- **Monitoring (3.5.19)** — `research/monitoring/`: DB-backed monitors,
  pure policy, in-process scheduler tick, hash-compare checks producing
  reviewable findings only.
- **UX (3.5.20)** — extracted panels (`verification`, `critic`,
  `execution-activity`, `reports`, `artifacts`, `monitors`, `branches`)
  - `lib/api/research-extensions.ts`; lean duplicate-backed branches
    (`parentSessionId`, clone service, no merge).
- **Hardening (3.5.21)** — `research/engines/` per-engine services behind
  a facade/barrel; `runtime/budget-enforcer.ts` + `usage-recorder.ts`;
  concurrent-run cap; security/recovery tests.
- **Validation (3.5.22)** — journey specs H+I/K, monitor seeded-change
  proof, `scripts/research-quality.eval.mjs`, closeout audit (plan 67).

Authz invariant throughout: outsider 404, viewer 403 on writes,
anonymous 401, one error shape.

## Limitations & deferrals

- Test-provider/fixture validation only — no live search/LLM providers
  exercised; provider-dependent timings and token accounting unmeasured
  (`tokensRecorded` is honestly false until providers report usage).
- Monitoring scheduler is in-process (no Redis/BullMQ); state is durable
  on the monitor row so restarts resume schedules.
- Branches are clones without merge/compare-merge semantics.
- `research-workspace.tsx` (~3,070 lines) and `research.service.ts`
  (~1,300) exceed the ~400-line target; extraction maps are documented
  in plan files 65/62. `apps/api/src/main.test.ts` was explicitly
  deferred by locked decision.
- Verification is deterministic substring/token checking, not semantic
  entailment; the critic is threshold heuristics over recorded statuses.
- Quality eval covers quantitative §26 targets on a golden corpus;
  the qualitative human-review rubric is not automated.

## Validation results

- API research suites: 122 unit tests pass (engines 59 unchanged through
  the split; synthesis, brain dedupe, artifacts, monitor policy +
  seeded-change, clone, budget/usage/security-hardening).
- Quality eval: citation disposition 100% (≥98), unsupported detection
  recall 100% (≥90), metadata completeness 99.7% (≥98) — exit 0.
- E2E: Tests A–G in `research-workspace.spec.ts`, H+I in
  `research-journey-hi.spec.ts`, J via monitor seeded-change test +
  panels spec, K in `research-journey-k.spec.ts`, L via hardening suite.
- Typecheck (api/web/shared) and ESLint on touched modules: green.
