# 233 — Product Analytics Golden Validation (3.14.24)

Status: complete (Wave 12 of the Stage 3.14.13–24 completion slice)
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.14.24

## MCP evidence

Serena `user-serena` live; bounded reads. Headroom `user-headroom`
live, 0 compressions this wave. RTK explicit-prefix.

## §1 Verdict

The blueprint §28 CRM Onboarding Redesign scenario passes end-to-end
in one E2E over a synthetic, clearly-labelled dataset: MET-001
(Seven-Day Activation Rate, RATIO) is defined, imported with a
duplicate row rejected, calculated deterministically
(baseline 140/700 = 0.20 → current 210/700 = 0.30), dashboarded,
segmented, experiment-evaluated (20% vs 23%, n=1000 → INCONCLUSIVE
with CI spanning zero), answered by the agent with evidence and no
causal claim, linked to the decision, outcome-reviewed
(TARGET_ACHIEVED at target 0.25, delta +50%, standing limitation),
recorded as an approved learning, drafted as an executive
presentation, monitored by a deduplicated alert, denied to an
outsider, and recovered by an idempotent import retry with zero
duplicate measurements. The outcome timeline ties decision,
experiment, outcome review, learning, and metric observations
together.

## §2 Additive repair found by the golden run

`MetricCalculation` / `metricCalculationResultSchema` gained
`numerator`/`denominator` (null except RATIO, which now returns
Σnum/Σden) — Step 3's "correct numerator/denominator" expectation
was previously not observable through the API.

## §3 Gates

| Gate                                    | Result     |
| --------------------------------------- | ---------- |
| Shared unit tests (`analytics.test.ts`) | 85/85 pass |
| Typecheck (turbo, 21 tasks)             | 21/21      |
| API + web build                         | pass       |
| E2E `analytics-golden.spec.ts`          | 1/1 pass   |

## §4 Notes / deferrals

- Release linkage uses milestone entities where present; the golden
  asserts decision/experiment/outcome/learning linkage (no RELEASE
  entity type exists in Product Brain).
- §29 large-scale quality evaluation (1M events, 20 metrics, …)
  remains a proposed fixture program, not a CI gate.
