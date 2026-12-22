# Stage 3.8.13 — Scope & Prioritization (Implementation Plan)

Status: Implemented against §17 of `docs/plans/stage_3.8.md` (subphase 3.8.13). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Scope classification and MoSCoW already existed as first-class fields from Wave A (scope enum; priority MUST/SHOULD/COULD/WONT _is_ MoSCoW), so this subphase adds the quantitative layer (RICE/ICE/impact-effort/custom) and the two working surfaces the acceptance gate names: defining MVP scope and seeing dependency conflicts _before_ baselining. Scores are computed server-side from declared inputs — a client-supplied score is never trusted.

## 2. Design

- **Prioritization block** (optional payload field, backward-compatible): `{method: RICE|ICE|IMPACT_EFFORT|CUSTOM, reach?, impact? (0–10), confidence? (0–1), effort?, ease? (0–10), customScore?, score?, explanation?}`. `score` is computed on create/update: RICE = reach·impact·confidence/effort, ICE = impact·confidence·ease, IMPACT_EFFORT = impact/effort, CUSTOM = customScore (2dp rounding). Incomplete inputs → no score stored (never invented). Pure helpers in `prioritization-score.ts`, shared by create, update, and bulk paths.
- **Bulk prioritization:** `POST /projects/:id/requirements/bulk-prioritize` applies scope/priority/prioritization per item through the version-checked update path (each item becomes its own revision with change reason "Bulk prioritization (3.8.13)" — scope-change history comes free from 3.8.16's revision log). Archived/cross-project items are reported in `skipped[]` with reasons, never silently dropped.
- **Dependency warnings:** `GET /projects/:id/requirements/scope-warnings` flags DEPENDS_ON edges where the source is IN_SCOPE or priority MUST and the target is OUT_OF_SCOPE (ERROR), DEFERRED or CANDIDATE (WARNING). UNDER_REVIEW targets don't warn (undecided, not contradictory). Sorted ERROR-first.
- **UI:** prioritization panel (method + inputs + explanation, server score shown read-only, per-requirement Save via version-checked PATCH); scope-warnings panel (project-wide, refresh button — dependency adds don't bump versions, so refetch is explicit); navigator scope filter doubles as the MVP scope board (IN_SCOPE preset over the list).

## 3. Tests and gate

| Gate                                                                                                                                                                             | Result              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| MiMo probe `req-waved-probe.mjs` (RICE score=1200; ERROR warning on IN_SCOPE→OUT_OF_SCOPE dep; bulk clears it)                                                                   | pass (19/19 checks) |
| E2E `requirements-prioritization.spec.ts` (editor scope + panel RICE → "Score: 1200"; ERROR warning via UI dep; bulk via API; refresh clears; scope filter; API score persisted) | pass                |
| Regression: all five `requirements-*` specs serial; typecheck 21/21                                                                                                              | pass                |

## 4. Honest deferrals

No drag-and-drop scope board — the filtered list + bulk endpoint covers the MVP-definition workflow at this scale. Warnings consider DEPENDS_ON edges only (BLOCKS semantics belong to the roadmap surfaces, §30). Impact/ease scales (0–10) are team-chosen conventions documented in the schema; there is no cross-requirement normalization pass.
