# Stage 3.9.10 — Roadmap Prioritization Engine (Implementation Plan)

Status: Implemented against §14 of `docs/plans/stage_3.9.md` (subphase 3.9.10). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Mirroring the proven 3.8 requirements scorer (pure function, missing inputs ⇒ no score, never invented) keeps 3.9.10 deterministic and reproducible — the same inputs preview and persist to the identical score because both paths call one function. The two roadmap-specific methods (MOSCOW classification, VALUE_RISK) are defined to compose with, not replace, the RICE/ICE family.

## 2. Design

- **Shared contracts** (`roadmaps/prioritization.ts`): methods RICE | ICE | MOSCOW | IMPACT_EFFORT | VALUE_RISK | CUSTOM; input block (reach/impact/confidence/effort/ease/value/risk/moscowLevel/customScore) + per-input `measured` flags; stored block adds server `score` + `explanation`.
- **Scorer** (`roadmaps-prioritization-score.ts`, pure): RICE = reach×impact×confidence/effort; ICE = impact×confidence×ease; IMPACT_EFFORT = impact/effort; VALUE_RISK = max(value−risk,0)×10; MOSCOW = 900/600/300/100 (consistent with the Wave B MoSCoW→priority map); CUSTOM = customScore. Explanations spell out the arithmetic, name missing inputs, and append measured-vs-estimated composition when flags are present.
- **Storage:** `payload.prioritization` on the item (strict payload + DTO nullable field + mapper safeParse); create/update inputs accept the block (null clears on update).
- **Endpoints:** `POST roadmaps/:id/prioritize-preview` (pure, read access), `POST roadmap-items/:id/prioritize` (member; version-checked write + revision + audit; explanation cites linked requirement/goal evidence counts), `GET roadmaps/:id/ranking` (score desc, unscored last, sequential ranks).
- **UI:** prioritization panel — method + MoSCoW selects, numeric inputs (blank = omitted), preview readout, apply with stored-block echo.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-prioritization.spec.ts` (RICE 125 reproduced twice; missing ⇒ null + named inputs; VALUE_RISK 50; ICE apply persists 20 with Evidence note; MOSCOW MUST = 900; ranking order; UI preview 12.5 + apply) | pass   |
| Typecheck 21/21; shared/API/web builds                                                                                                                                                                              | pass   |

## 4. Honest deferrals

No sensitivity/what-if sweeps (preview is single-input-set; varying one input is two calls); CUSTOM is a supplied score, not weighted components (requirements parity); measured flags are advisory text in the explanation, not confidence intervals; ranking is per-roadmap only (cross-roadmap comparison would need normalization rules — deferred).
