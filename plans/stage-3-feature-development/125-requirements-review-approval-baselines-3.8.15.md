# Stage 3.8.15 — Review, Approval & Immutable Baselines (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.8.md` (subphase 3.8.15). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The lifecycle (`DRAFT→SUBMITTED→IN_REVIEW→CHANGES_REQUESTED→APPROVED→SUPERSEDED→ARCHIVED`) was already transition-validated since Wave A, and the `RequirementReview` table already existed — this subphase adds the approval _gate_, the review action endpoint, and baselines over the approved set. One sequencing note the plan didn't call out: `SUBMITTED→IN_REVIEW` (a reviewer taking the work) is a lifecycle move via the editor, while the review endpoint records decisions (`APPROVED`/`CHANGES_REQUESTED`/`REJECTED` from `IN_REVIEW`, `SUBMITTED` from `DRAFT`, `SUPERSEDED` from `APPROVED`) — the UI makes that split explicit.

## 2. Design

- **Approval gate:** in `requirements.service.ts` `updateRequirement`, a transition to `APPROVED` requires the merged payload to carry acceptance criteria **or** `criteriaException=true` — evaluated on merged state, so criteria + approval in one PATCH is legal. Otherwise 400 with a named remedy.
- **Review endpoint:** `review.service.ts` validates the from-state per action (400 listing expected states otherwise), delegates the transition to `updateRequirement` (member role + gate enforced there; rationale rides as the revision change reason without overwriting the requirement's own rationale field), then inserts the immutable `RequirementReview` row (action, rationale, optional reviewerId). Returns `{review, requirement}`.
- **Baselines:** `baseline.service.ts` — create freezes every APPROVED requirement (REQ key, entity version, full snapshot) in one transaction, audited as `requirement.baseline_created`; no update/delete endpoints exist by design. Compare diffs the frozen set against current non-archived requirements keyed by REQ key: added / removed (incl. archived) / changed (version moved) / unchanged count.
- **UI:** review panel (state-aware action buttons, rationale, optional reviewer user ID, gate hint when criteria are missing, immutable history list) and baseline panel (create, frozen item list, compare drift readout).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                | Result                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Fake-provider probe `req-wavee-probe.mjs` (submit→IN_REVIEW ✓; approve without criteria → 400 gate ✓; criteria then approve 201 ✓; history rows SUBMITTED+APPROVED ✓; baseline froze REQ-001 ✓; edit after baseline leaves snapshot immutable (v5 frozen vs v6 current) ✓; compare flags changed REQ-001 ✓; approve-from-DRAFT → 400 ✓; anon 401 ✓) | pass (29/29 overall probe) |
| E2E `requirements-governance.spec.ts` (dependencies + evidence via UI; submit via review panel; IN_REVIEW via editor; gated Approve shows alert; Add criterion clears gate; Approve succeeds; baseline create + compare `Changed: 1`; API asserts on review rows + frozen title; anon 401)                                                          | pass                       |
| Requirements regression (6 specs, `--workers=1`)                                                                                                                                                                                                                                                                                                    | pass (6/6)                 |
| `turbo run typecheck`                                                                                                                                                                                                                                                                                                                               | pass (21/21)               |

## 4. Honest deferrals

Reviewer assignment is a free-text user ID stored on the review row (no user picker/notification system exists — same deferral as 3.4/3.7); Wave G adds the assignment surface. Baseline supersession (marking an old baseline SUPERSEDED) is modeled by the `status` column but no endpoint flips it yet. Baseline compare is keyed by REQ key (stable across edits); branches land in 3.8.20.
