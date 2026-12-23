# Stage 3.9.22 — Roadmap End-to-End Validation (Implementation Plan)

Status: Implemented against §26 (journey) and §27 (golden dataset) of `docs/plans/stage_3.9.md` (subphase 3.9.22), closing Stage 3.9 against the §29 definition of done. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Both validation specs are executable evidence over the shipped surface — no new product code. The journey walks the twelve blueprint steps in dependency order on one SaaS CRM MVP roadmap; the golden spec seeds the §27 fixture shape and measures the §27 metrics directly. Two semantics the specs pin down: scenario `delayedMilestones` entries are objects (`{itemId,title,baselineFinish,scenarioFinish,shiftWorkingDays}`), and risk ownership/unestimated rules fire only for committed planning statuses (PLANNED+) — the golden seed patches its ground-truth items to PLANNED after creation because the strict create input carries no planningStatus (Wave A design).

## 2. Design

- **Journey** (`roadmap-journey.spec.ts`): create CRM MVP roadmap + 6 estimated/dated items → import 2 more → generate preview (fake provider) + apply into a new roadmap (≥1 item) → dependency chain + schedule calculate (finish on/after critical chain, milestone finish == project finish) → UI Gantt bars render → simulate Auth +3wd (finishShift == 3, launch in delayedMilestones) + persist scenario → lifecycle IN_REVIEW→APPROVED + baseline → rename Billing (canonical change) → adopt scenario into new roadmap → export canonical (shows "Billing v2") vs baseline export (frozen "Billing") → restore baseline (canonical title back) → viewer 403 / outsider 404 / anon 401.
- **Golden** (`roadmap-golden.spec.ts`): 100 items (10 RELEASE + 20 MILESTONE + 70 FEATURE, parented), 50 chain dependencies F2→…→F51 plus 10 milestone deps on F2. Metrics asserted:
  - Dependency correctness: analysis `hasCycle=false`, F1 downstream ⊇ F51 (≥50 nodes).
  - Schedule correctness 100%: chain F1..F5 (2/3/2/1/1 PERSON_DAYS from Mon 2026-01-05) scheduled exactly 01-05→06, 01-07→09, 01-12→13, 01-14→14, 01-15→15.
  - Conflicts: 10 milestone-target conflicts (M1..M10 target 2026-01-09 vs F2-driven finish 01-12).
  - Cycles accepted 0: closing F1→F51 rejected 400 at create.
  - Capacity scenarios ×10 (plan, −50%…+100%): all simulate 201; scenario isolation 100% (all 100 item versions identical before/after).
  - Impact recall 100%: 10 requirements approved + IMPLEMENTS-linked to F10..F19; each impact report contains its linked item (10/10).
  - Baseline mutations 0: rename after baseline; baseline export still shows original title, not the mutation.
  - Unauthorized successes 0: viewer item-create/patch/comment + outsider read + anon read all fail (403/403/403/404/401).
  - Lost revisions 0: five sequential version-checked PATCHes all land (versions monotonic, no lost update).
  - Risk precision/recall (measured, printed by the spec): MISSING_OWNERSHIP truth = F60..F69 PLANNED-without-owner → precision 1.0, recall 1.0 (10/10). UNESTIMATED_WORK truth = F70 (sole unestimated item) → precision 1.0, recall 1.0 (1/1; small truth set by construction — the category is also exercised at scale in the 3.9.14 risk spec).

## 3. Tests and gate

| Gate                                                 | Result                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| E2E `roadmap-journey.spec.ts` (all 12 steps)         | pass                                                        |
| E2E `roadmap-golden.spec.ts` (all §27 metrics above) | pass                                                        |
| Risk metrics actuals                                 | MISSING_OWNERSHIP P=1.0 R=1.0; UNESTIMATED_WORK P=1.0 R=1.0 |

## 4. Honest deferrals

Journey "generate" runs on the deterministic fake provider (suite env-pinned `AI_PROVIDER=test`); live-model generation quality was probed per-wave with MiMo (Waves B/G/I) and is not re-litigated here. Golden risk P/R covers the two seedable ground-truth categories; the other eight categories are covered behaviorally in the 3.9.14 spec, not precision-measured. Golden schedule correctness is asserted exactly on the 5-item chain and structurally (analysis/conflicts) on the full 100-item graph — not a per-item oracle for all 100 (the engine is deterministic; the chain pins its semantics). Fixture dep count is 60 edges (50 chain + 10 milestone conflict fixtures) vs the blueprint's nominal 50 — recorded here rather than forced.
