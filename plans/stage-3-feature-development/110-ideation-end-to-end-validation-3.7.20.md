# Stage 3.7.20 — End-to-End Validation & Full Regression (Implementation Plan)

Status: Implemented against §24 of `docs/plans/stage_3.7.md` (subphase 3.7.20). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound: one journey spec that walks the entire blueprint arc — raw idea → clarify → explore → brainstorm → challenge → compare (+human override) → prioritize → assumptions/hypothesis/experiment (+learning) → visualize → research launch → convert → decision → comment — asserting at each stage through the UI and closing with cross-cutting API assertions (concept SELECTED + canvas/converted stamps, decision persisted, completed experiment with learning, activity contains `idea.created`/`concept.evaluated`/`concept.selected`/`idea.converted`, priority drivers cite the completed experiment). Deterministic fake provider, semantic assertions only, same skeleton as the per-wave specs.

## 2. Design

- **Spec**: `tests/e2e/ideation-journey.spec.ts` (1 test, `test.setTimeout(600_000)`; runs in ~3s against the fake provider). §12 doubles as the 3.7.19 authz matrix (see plan 109).
- **Regression scope**: typecheck (turbo, all 21 tasks), shared (74) + ai-core (16) + API (249) unit/integration suites, eslint on `apps/api/src/ideation`, and all seven ideation E2E specs (workspace, concepts, evaluate, validation, integrations, history, journey).
- **Real-model evidence** carried from earlier waves (no new model surfaces in Waves E–G): MiMo probes green for clarify (Wave A, 2/2), explore+brainstorm (Wave B), challenge+compare (Wave C), assumptions+validation (Wave D) — recorded in plan files 91–103. Waves E/F/G are deterministic (canvas projection, conversion assembly, history/comments) and need no model probe.

## 3. Tests and gate

| Gate                                                                                                       | Result                                                             |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| E2E `ideation-journey.spec.ts` (full arc + authz matrix)                                                   | pass 1/1                                                           |
| E2E all ideation specs (5 parallel + validation/integrations serial rerun after parallel-contention flake) | pass 7/7                                                           |
| `pnpm exec turbo run typecheck`                                                                            | 21/21                                                              |
| shared tests / ai-core tests                                                                               | 74/74, 16/16                                                       |
| API tests                                                                                                  | 249/249 (23 files; legacy `main.test.ts` 69 tests now passing too) |
| eslint `apps/api/src/ideation`                                                                             | clean                                                              |

## 4. Honest deferrals

Journey uses the fake provider only; a real-model (Ollama/MiMo) ideation journey was **not** run in Wave G — per-wave probes (Waves A–D) are the real-model evidence, and Waves E–G added no model surfaces. Prior-stage spot regression beyond the API suite was skipped (canvas/research suites unchanged by 3.7 except the evaluation-audit stamp and shared ideation additions). Blueprint §28 deferrals respected throughout: no autonomous launches, outreach, purchases, AI testimonials, unrestricted decisions, or portfolio-wide innovation management.
