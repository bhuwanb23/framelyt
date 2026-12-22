# Stage 3.7.10 — Comparison Engine (Implementation Plan)

Status: Implemented against §14 of `docs/plans/stage_3.7.md` (subphase 3.7.10). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Comparison is only useful if criteria are _shared_ and scores carry their evidence: the model returns one row per concept with a score + rationale per criterion, ids/criterion names copied exactly (prompt demands it; server validates membership before scoring and drops unknown rows). Human override is a first-class field (`humanScore`) that replaces the AI score everywhere downstream, including prioritization.

## 2. Design

- **API**: `POST /ideas/:id/compare` `{conceptIds[2..6], criteria?}` (defaults: Problem clarity, User value, Feasibility, Differentiation, Evidence strength) → one persisted `Evaluation{kind: COMPARISON}` per concept; `PATCH /evaluations/:id/scores` `{criterion, humanScore|null, rationale}` human override (unknown criterion → 400); `GET /concepts/:id/evaluations?kind=COMPARISON` history.
- **Prompt**: `Concept <id>:` blocks (also the fake provider's extraction anchors) + `Criterion "<name>"` lines; marker last; `maxTokens` 4000.
- **UI**: concept checkboxes → Run comparison → per-concept score rows with AI score, human score input + Save, rationale text.

## 3. Tests and gate

| Gate                                                                                                  | Result      |
| ----------------------------------------------------------------------------------------------------- | ----------- |
| E2E `ideation-evaluate.spec.ts` (compare 2 → "Problem clarity" rows → human 9 override shows "You 9") | pass (fake) |
| MiMo probe (2 runs: 2 rows × 5 criteria; override persisted `humanScore=9`)                           | 2/2 pass    |

## 4. Honest deferrals

Scores from different runs are not normalized (a 7 from January vs a 7 from June mean whatever the model meant then) — latest comparison wins in prioritization, older rows remain as history. No weighted criteria in this subphase (weights are the 3.7.11 ranker's fixed formula, shown transparently).
