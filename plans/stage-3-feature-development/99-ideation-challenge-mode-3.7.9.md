# Stage 3.7.9 — Challenge Mode (Implementation Plan)

Status: Implemented against §13 of `docs/plans/stage_3.7.md` (subphase 3.7.9) — signature capability. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and strengthened by layering: deterministic structural checks (missing users/value-prop/differentiation/capabilities/risks/questions/evidence) run first and are always present; the AI critique adds judgment on top. Merged findings dedupe by title with deterministic winning ties (reproducible beats plausible). Every finding carries `source: AI | DETERMINISTIC` and a severity; nothing is a verdict.

## 2. Design

- **API**: `POST /concepts/:id/challenge` (member+) → persisted `Evaluation{kind: CHALLENGE, findings, summary}`; `GET /concepts/:id/evaluations?kind=` lists history. Audit `concept.evaluated`.
- **Deterministic checks** (`deterministicChallengeFindings`): 7 structural gaps, each with a one-line why. Pure function — unit-testable without a model.
- **AI critique**: shape block + ≤3 repairs, `maxTokens` 3000, marker last. Findings capped at 40 total after merge.
- **UI**: per-concept Challenge button; findings list with severity + source chips.

## 3. Tests and gate

| Gate                                                                                                                           | Result      |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| E2E `ideation-evaluate.spec.ts` (AI finding "Unproven willingness to pay" + deterministic "No evidence attached" both visible) | pass (fake) |
| MiMo API probe `ideation-wavec-probe.mjs` (2 runs: 9 and 11 merged findings, sources `DETERMINISTIC,AI`)                       | 2/2 pass    |

## 4. Honest deferrals

Challenge runs are one-shot snapshots — re-running appends a new Evaluation rather than diffing against the last (diffing belongs to 3.7.17 history). Deterministic checks are structural only; semantic weaknesses (contradictions between fields) remain AI/human territory.
