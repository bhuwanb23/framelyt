# Stage 3.7.4 — Idea Capture & Clarify (Implementation Plan)

Status: Implemented against §8 of `docs/plans/stage_3.7.md` (subphase 3.7.4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Capture is deliberately dumb (title/raw/problem/audience/constraints → `RAW` idea, audit `idea.created`); all intelligence sits in the _preview_ step. Clarify questions are candidates the user answers and saves explicitly — the AI never writes answers on the user's behalf, and the preview persists nothing.

## 2. Design

- **API**: `POST /projects/:id/ideas`, `GET /projects/:id/ideas`, `GET /ideas/:id` (detail with concepts+branches), `PATCH /ideas/:id` (version-checked, status-transition-validated), `POST /ideas/:id/clarify-preview`. Authz unchanged: outsider 404, viewer 403 on writes, anon 401.
- **Clarify AI** (`ideation-ai.service.ts`): exact pretty-printed shape block in the prompt (`questions`/`assumptions` arrays, `restatedProblem`), ≤3 attempts with transport-code → schema-issue feedback, `maxTokens` 2000, marker `IDEATION_CLARIFY_JSON_REQUEST` for the fake provider.
- **UI**: navigator capture form; workbench "Clarify with AI" → preview panel (question textareas, assumption list, restated problem) → "Save answers" PATCHes `clarifications` with `expectedVersion`. Version conflicts surface as inline errors, never silent overwrites.

## 3. Tests and gate

| Gate                                                                                        | Result               |
| ------------------------------------------------------------------------------------------- | -------------------- |
| E2E `ideation-workspace.spec.ts` (capture → clarify preview → save → API anon 401)          | pass (fake provider) |
| MiMo API probe `ideation-claim-probe.mjs` (2 runs: 5 questions, 5–6 assumptions each, ~10s) | 2/2 pass             |
| API build + web build                                                                       | pass                 |

## 4. Honest deferrals

Clarify uses idea fields only; Product Brain retrieval joins at Explore (3.7.5, Wave B). Saved clarifications are plain question/answer pairs — no per-question provenance or threading in this stage.
