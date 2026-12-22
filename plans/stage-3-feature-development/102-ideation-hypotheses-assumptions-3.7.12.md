# Stage 3.7.12 — Hypothesis & Assumption Engine (Implementation Plan)

Status: Implemented against §16 of `docs/plans/stage_3.7.md` (subphase 3.7.12). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Assumptions and hypotheses are first-class records with human-owned status (`OPEN → TESTING → VALIDATED/INVALIDATED`), not prose inside a concept. The AI's only role is extraction-on-demand (a checkbox preview); a human decides both selection and status. That boundary is what makes the records safe to feed prioritization (3.7.11).

## 2. Design

- **Records**: `Assumption{conceptId?|ideaId?, statement, category?, status, version}` and `Hypothesis{conceptId, statement, successMetric?, status, version}`; version-checked PATCHes (409 on stale), audit rows.
- **Routes**: assumptions create (concept or idea scoped)/bulk-apply/list×2/update; hypotheses create/list/update; `POST /concepts/:id/assumptions-preview` (marker-last, shape block, ≤3 repairs) → checkbox apply via bulk.
- **UI**: per-concept assumptions list with inline status select, manual add, "Extract with AI" preview; hypotheses list with status select + manual add.

## 3. Tests and gate

| Gate                                                                                    | Result      |
| --------------------------------------------------------------------------------------- | ----------- |
| E2E `ideation-validation.spec.ts` (extract → save 2 → OPEN visible; hypothesis add)     | pass (fake) |
| MiMo probe `ideation-waved-probe.mjs` extraction ×2 (5–6 assumptions each, categorized) | 2/2 pass    |

## 4. Honest deferrals

No assumption→hypothesis promotion button (statements differ in kind; a human rewrites). Validated-state transitions accept any from-state (no transition table) — the version check is the guardrail here.
