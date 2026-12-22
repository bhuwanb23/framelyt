# Stage 3.9.8 — Milestone & Release Management (Implementation Plan)

Status: Implemented against §12 of `docs/plans/stage_3.9.md` (subphase 3.9.8). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Wave A already modeled the split the blueprint asks for — `targetDate` (aspiration) vs `committedDate` (promise), plus `dateConfidence`/`dateApproved` and readiness criteria on the payload — so 3.9.8 is surfacing and guarding those fields, not remodeling. The panel edits through the same version-checked update as every other item field; a stale save 409s instead of clobbering.

## 2. Design

- **Milestone panel** (`roadmaps-milestone-panel.tsx`, region "Milestone and readiness") for the selected item:
  - MILESTONE/RELEASE items: target date + committed date inputs (sent as full ISO timestamps, null clears), confidence select (LOW/MEDIUM/HIGH, null clears), date-approved checkbox; one "Save milestone dates" action.
  - All items: readiness criteria checklist — add (client-generated criterion ids; shared `idSchema` is non-empty-string), toggle done, remove, persisted via one "Save readiness" action. Note the create schema intentionally lacks `readinessCriteria`/`dateApproved` (Wave A) — criteria are seeded via the update path.
- **Derived risk indicators** (read-only, computed live from loaded items): overdue target (targetDate past, not COMPLETED/CANCELLED), blocked by incomplete dependencies, has blocked child items. No persisted risk state to drift.
- Local form state syncs on item id+version; save confirmations intentionally survive the parent-reload version bump (message-clearing race found and fixed during E2E).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                  | Result |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-dependencies.spec.ts` (UI: overdue indicator on past-target milestone, confidence MEDIUM→HIGH + dates saved with version, criterion added + saved; API verifies persisted confidence/committed/criteria) | pass   |
| Typecheck 21/21; web production build                                                                                                                                                                                 | pass   |
| Acceptance gate: milestones/releases manageable with target-vs-committed honesty                                                                                                                                      | pass   |

## 4. Honest deferrals

No approval workflow behind `dateApproved` (flag only — approval lifecycle is 3.9.18); no slip/trend history (target changes are revision rows, diffed in 3.9.18); risk indicators are the three derived signals above (3.9.14 owns risk intelligence); readiness applies to any item type, not only milestones.
