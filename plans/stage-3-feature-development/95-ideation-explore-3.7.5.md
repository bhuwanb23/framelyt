# Stage 3.7.5 — AI Explore (Implementation Plan)

Status: Implemented against §9 of `docs/plans/stage_3.7.md` (subphase 3.7.5). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Explore is context-aware expansion, not brainstorming with a different name: it retrieves project context through the existing `ContextService` (the same budgeted, injection-scanned blocks chat uses) and returns _directions_ to consider — options, never verdicts. The blueprint's "grounded in the Product Brain" is honored by retrieval; the model is instructed to say when context does not support a direction.

## 2. Design

- **API**: `POST /ideas/:id/explore-preview` `{focus?}` → `{directions[{title,summary,rationale}], questions[], assumptions[]}`. Preview persists nothing; `document`-style apply is creating concepts from a direction via the manual form (directions are lenses, not concepts).
- **Retrieval**: `ContextService.buildContext(userId, projectId, {prompt})` over idea fields + saved clarifications; the resulting `userPrompt` is embedded (≤6000 chars) as untrusted context beside the idea text.
- **Prompt hygiene (learned this wave)**: the fake provider's `estimateText` echoes only the tail after the last `User request:\n`, which the embedded context contains — so the `IDEATION_EXPLORE_JSON_REQUEST` marker sits **last** in the user prompt. All later ideation surfaces follow the marker-last rule.
- **Hardening**: exact shape block, ≤3 repair rounds (transport code → schema issues), `maxTokens` 3000.

## 3. Tests and gate

| Gate                                                                         | Result   |
| ---------------------------------------------------------------------------- | -------- |
| E2E `ideation-concepts.spec.ts` explore preview (fake: "Narrow wedge")       | pass     |
| MiMo API probe `ideation-waveb-probe.mjs` (2 runs: 4 directions each, 8–57s) | 2/2 pass |

## 4. Honest deferrals

Selected-entity/artifact context pins (`selectedEntityIds`) are not exposed in the explore UI yet — retrieval is prompt-based like chat's default. Directions do not auto-create branches (3.7.8 owns branch structure); a direction becomes structure only when the user writes/selects it into a concept.
