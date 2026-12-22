# Stage 3.7.11 — Evidence-Aware Prioritization (Implementation Plan)

Status: Implemented against §15 of `docs/plans/stage_3.7.md` (subphase 3.7.11). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the model firmly out of the ranking loop: priorities are a deterministic function of transparent inputs (latest comparison mean with human overrides applied, evidence-link count, validated/open hypotheses, completed experiments, residual risks/questions). The formula lives in shared (`rankConcepts`, 45/20/20/15) next to the research opportunity engine's precedent, and every ranked row carries its drivers in plain language.

## 2. Design

- **API**: `GET /ideas/:id/priorities` → `PriorityRanking[]{conceptId, title, priority 0–100, drivers[]}` sorted desc. Inputs assembled server-side per concept; unscored concepts rank on completeness/evidence alone with an honest "no scored evidence yet" driver.
- **Formula** (shared, pure): 45% evaluation mean (human ?? AI), 20% evidence (count/5 capped), 20% validation progress (validated+completed over total hypotheses+experiments), 15% completeness (risks+questions residual). No ML, no model call.
- **UI**: "Refresh" computes and renders the ordered list with drivers; nothing auto-saves or auto-selects.

## 3. Tests and gate

| Gate                                                                                             | Result      |
| ------------------------------------------------------------------------------------------------ | ----------- |
| E2E `ideation-evaluate.spec.ts` (ranking renders after compare+override; API: 3 concepts ranked) | pass (fake) |
| MiMo probe (`priorities` returns ordered rows with drivers; means reflect override)              | pass        |

## 4. Honest deferrals

Weights are fixed, not user-tunable (tuning UI is a portfolio-management feature in the §28 deferral list's spirit). Hypothesis/experiment inputs are 0 until Wave D lands their UI — the formula already consumes them.
