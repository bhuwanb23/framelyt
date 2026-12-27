# 225 — Product Analytics Statistical Analysis (3.14.16)

Status: Completed (completion slice 3.14.13–24, Wave 4 of 13)
Tracker: row `3.14.16` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `experiments-panel.tsx` and `analytics.service.ts`.
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (66)`; logs `brag-output\work\req3142-w4-*`.
- A sign error in the incomplete-beta front factor was caught by the Welch fixture test (p=0.00051 vs expected ~0.003), fixed, and verified against known CDF values (t₍₃₈₎ 2.0244→0.975, 3.1623→0.99846).

## §1 Verdict

Statistical calculations match trusted reference values and report their assumptions: the blueprint 20%-vs-23% example correctly evaluates INCONCLUSIVE (a wide CI, never a declared win from percentages alone), clear effects are POSITIVE with practical-importance judged against an explicit minimum effect, and small samples, repeated looks, and unconfirmed randomization all surface as warnings.

## §2 Design

- Shared pure core: `normalCdf`/`normalQuantile`, Student-t CDF via regularized incomplete beta (continued fraction), `wilsonProportionCi`, `differenceInProportions` (Newcombe hybrid CI, pooled z, Cohen's h), `differenceInMeans` (Welch t/df/CI, Cohen's d), seeded `bootstrapProportionDifferenceCi` (mulberry32, deterministic), `powerForProportions`, and `evaluateProportionExperiment` (verdict from CI, practical-importance vs `minimumPracticalEffectAbs`, warnings, assumptions list).
- API: `POST .../experiments/:experimentId/evaluate` computes from latest per-variant recorded counts (successes=numerator or value×trials, trials=denominator or sampleSize), persists the evaluation into a new treatment-variant result row's `statsJson` (history preserved), audits `experiment.evaluated`; saved `EXPERIMENT` analyses compute without persisting.
- UI: Evaluate button + verdict/CI/p/warnings in the experiments panel.
- Contract note: `analytics-query.spec.ts` non-executable example moved EXPERIMENT→OUTCOME (3.14.18).

## §3 Gates

| Gate                                  | Result                                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Shared build + units                  | pass; analytics tests 66/66 (20/23 inconclusive p≈0.10, 20/30 positive, Welch t=3.162 p≈0.0031, bootstrap determinism, power≈0.80 @2940) |
| 30                                    |                                                                                                                                          | Typecheck | 21/21 fresh |
| Builds api+web                        | pass                                                                                                                                     |
| E2E `analytics-stats.spec.ts`         | 1 passed (400 no-results, INCONCLUSIVE blueprint case, POSITIVE clear effect, saved EXPERIMENT run, panel verdict)                       |
| E2E `analytics-query.spec.ts` (rerun) | 1 passed                                                                                                                                 |
| Serena diagnostics                    | `{}`                                                                                                                                     |

## §4 Deferrals

- Means evaluation from recorded results needs SD inputs the result contract doesn't carry; `differenceInMeans` is available in shared for the agent/outcome waves to call with explicit summaries.
- Sequential-testing corrections (alpha spending) beyond the repeated-looks warning: deferred.
