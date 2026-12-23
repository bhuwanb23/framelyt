# Stage 3.8.8 — Acceptance Criteria Engine (Implementation Plan)

Status: Implemented against §12 of `docs/plans/stage_3.8.md` (subphase 3.8.8). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Criteria are owned children of the requirement (validated payload array with stable ids), not relationships — the one place the blueprint's "no unrestricted arrays" note does not force a separate table. The gate ("every approved functional requirement has criteria or an recorded exception") is enforced at approval time in Wave E by reading `acceptanceCriteria` + `criteriaException`, both already modeled here.

## 2. Design

- **Model:** `acceptanceCriteria[]` items `{id, format: GIVEN_WHEN_THEN | CHECKLIST, text, status?: PENDING | MET | WAIVED, verificationMethod?}` (max 50, ids stable across edits; server assigns ids on bulk create when absent).
- **Editing:** editor panel list with per-criterion Remove and an add row (format select + text); all mutations go through the version-checked PATCH (new revision each time). Manual, AI-generated (3.8.7 revise GENERATE_CRITERIA/EDGE_CASES), and generation-flow criteria (3.8.5) all land in the same array.
- **Exception:** `criteriaException` boolean ("No acceptance criteria needed") — the explicit recorded exception the gate requires; approvals (Wave E) accept `criteria.length > 0 || criteriaException`.

## 3. Tests and gate

| Gate                                                                                                                 | Result |
| -------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `requirements-capture.spec.ts` (manual CHECKLIST add; AI criteria append → ≥3; generated req criteria=2 via API) | pass   |
| MiMo probe GENERATE_CRITERIA (9 criteria, GIVEN_WHEN_THEN + CHECKLIST mix)                                           | pass   |

## 4. Honest deferrals

No test-case export yet (3.8.19 export wave emits the criteria checklist). Criterion status transitions (PENDING→MET) are modeled but have no dedicated UI until the review flow (Wave E/G) — criteria describe expected behavior; they do not prove testing passed (§3.8.8 distinction preserved).
