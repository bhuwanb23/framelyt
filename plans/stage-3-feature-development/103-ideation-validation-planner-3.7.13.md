# Stage 3.7.13 — Validation Experiment Planner (Implementation Plan)

Status: Implemented against §17 of `docs/plans/stage_3.7.md` (subphase 3.7.13). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one deliberate boundary kept: completing an experiment records learning and feeds the hypothesis _visibly_ (prioritization driver + hypothesis stays linked), but never auto-flips hypothesis status — a human reads the learning and decides. The blueprint's deferrals (no autonomous launches, no outreach, no purchases) bound the planner hard: it _proposes_ experiments; running them is entirely out-of-band human work recorded back as learning.

## 2. Design

- **Records**: `Experiment{conceptId, hypothesisId?, title, method, successMetric, effort, risk, status PROPOSED|RUNNING|COMPLETED|ABANDONED, learning?, version}`.
- **Routes**: create/bulk-apply/list under a concept (hypothesis membership validated → 400), version-checked PATCH incl. `learning`; `POST /concepts/:id/validation-preview {hypothesisId?}` → proposed experiments (checkbox apply).
- **Prioritization feed**: completed experiments count in the 3.7.11 ranker (`1 completed experiment(s)` driver) — learning literally moves the ranking only through human-recorded outcomes.
- **UI**: per-concept experiments with method/metric/effort/risk shown, status select, learning input + save.

## 3. Tests and gate

| Gate                                                                                               | Result      |
| -------------------------------------------------------------------------------------------------- | ----------- |
| E2E `ideation-validation.spec.ts` (plan preview → save → COMPLETED → learning saved → API asserts) | pass (fake) |
| MiMo probe (validation ×2, bulk apply, complete+learning persisted, priority driver present)       | 2/2 pass    |

## 4. Honest deferrals

Planner proposes 1–6 experiments; MiMo typically returns 1–2 compact ones (accepted — schema min is 1, quality over count). No scheduling/reminders/recruiting (blueprint §28). Learning is free text; structured outcome fields would be a later refinement.
