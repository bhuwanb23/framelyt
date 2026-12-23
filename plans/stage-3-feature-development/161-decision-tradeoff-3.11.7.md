# 161 — Alternatives & trade-off engine (Stage 3.11.7)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §11 (3.11.7). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.7. Serena/Headroom namespaces still absent in-agent (per-wave discovery check; fallback protocol per Wave 0 — bounded detached logs `brag-output\work\req311-waveg-*`).

## §1 Verdict

Gate **passed**: comparison is a pure deterministic function of recorded criteria + weights — identical inputs return identical outputs (unit-tested deep-equal + E2E byte-identical repeat call); effort-like dimensions are inverted onto a higher-is-better scale; missing criteria never contribute; score provenance (measured / user estimate / AI assumption) is counted per alternative and surfaced, with an explicit "not objective truth" note whenever AI-assumption scores are present.

## §2 Design

- Shared contracts in `packages/shared/src/decisions/tradeoff.ts`: 9-dimension list, inverted-dimension set, compare input (`weights` record validated against dimension keys, `scenarioNote` echoed), per-dimension score, per-alternative comparison (total, weighted 0..10, raw total, source counts), output (applied weights, ranking with id tie-break, recommendation, deterministic recommendation draft, `hasAiAssumptionScores`).
- Pure engine `decisions-tradeoff-engine.ts`: no clocks/randomness/I/O; weighted denominator only counts scored dimensions with weight > 0.
- Read-gated `POST /decisions/:id/compare` via thin tradeoff service over `DecisionsService.getDecision`; writes nothing.
- UI: assistant "Compare alternatives" enabled; ranking list with weighted scores, AI-assumption flags, and the recommendation draft.

## §3 Tests / gate

| Check                                             | Result                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| shared/api builds                                 | clean                                                                                                 |
| web build                                         | clean                                                                                                 |
| typecheck                                         | 21/21                                                                                                 |
| engine unit (`decisions-tradeoff-engine.test.ts`) | 3/3 (determinism, hand-computed scores/inversion/provenance counts, tie-break + empty)                |
| E2E `decision-tradeoff.spec.ts`                   | 1 passed (reproducibility, COST-weight sensitivity flip, provenance counts, outsider 404, UI ranking) |

## §4 Honest deferrals

- Criterion-level editing UI (per-dimension score entry) is not in this wave; criteria are recorded via the existing decision update (payload v1 per plan risk note). The assistant comparison surface is the wave's UI deliverable.
- Weights are per-request sensitivity inputs, not persisted scenarios; persisting named weight scenarios is a later refinement.
- No AI scoring in this wave by design: scores come only from recorded criteria; the engine never invents values (unscored dimensions stay null).
