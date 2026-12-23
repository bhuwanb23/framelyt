# Stage 3.9.17 — Living Roadmaps & Change Impact (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.9.md` (subphase 3.9.17). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with one vocabulary correction: §21's "approved requirement is removed from MVP scope" has no OUT_OF_SCOPE lifecycle in the 3.8 requirements machine (DRAFT/SUBMITTED/IN_REVIEW/CHANGES_REQUESTED/APPROVED/SUPERSEDED/ARCHIVED) — APPROVED→SUPERSEDED is the removed-from-scope transition, and the impact rules key off that. Everything else (find linked items → affected milestones → recalculate → report → suggest → approval later) decomposes over Wave C links + the 3.9.12 engine; applying suggestions waits for 3.9.18 approval, keeping the gate ("suggestions without silently modifying the approved roadmap") structural.

## 2. Design

- **Contracts** (`roadmaps/impact.ts`): preview input `{requirementIds[]}`; report `{requirementIds, requirements[{id,title,lifecycleStatus}], roadmaps[{roadmapId, affectedItems, affectedMilestones[ancestor|downstream], staleLinks, finishDate, finishWithoutLinkedItems, finishShiftWorkingDays}], suggestions[]}`.
- **Service** (`RoadmapsImpactService.compute`): IMPLEMENTS links → affected items grouped by roadmap; milestones via parent-chain ancestors + transitive dependent closure; stale = `relationship.createdAt < requirement.updatedAt`; schedule delta = 3.9.12 engine baseline vs linked-items-excluded (shift = working days the linked scope adds); deterministic suggestions — REVIEW_SCOPE (req SUPERSEDED/ARCHIVED), REQUIREMENT_NOT_APPROVED, STALE_LINK, VERIFY_COMPLETED, ESTIMATE_MISSING. Endpoints: `GET requirements/:requirementId/roadmap-impact` (404 unknown) and `POST roadmaps/:id/impact-preview` (404 wrong-project requirement); audit `roadmap.impact.analyzed`; zero canonical writes.
- **Stale-link risk (→3.9.14):** new STALE_LINK category (MEDIUM, key `STALE_LINK:itemId:requirementId`) fed by the same createdAt<updatedAt comparison inside risk detection.
- **Bug fixed en route:** Wave H's UNCLEAR_REQUIREMENT read `payload.lifecycleStatus` and `payload.description`, but 3.8 requirements store `payload.lifecycle` and `payload.statement` (DTO description derives from statement) — every linked requirement was being flagged unclear. Both keys corrected (with mapper-identical legacy fallbacks) and locked by a phase-1 E2E assertion (approved+described req ⇒ no UNCLEAR flag).
- **Panel:** requirement picker (link-targets endpoint, REQUIREMENT only) → preview report (items, milestones, finish/shift, stale count, suggestions).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                      | Result |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-impact.spec.ts` (APPROVED: clean report, milestone ancestor, finish 2026-01-09 vs without-linked 2026-01-06 shift +3, no UNCLEAR flag; APPROVED→SUPERSEDED: REVIEW_SCOPE + stale link in report and STALE_LINK risk, canonical item version unchanged; preview endpoint agrees; unknown req 404; panel UI names item+milestone+REVIEW_SCOPE) | pass   |
| Typecheck 21/21; shared/API/web builds                                                                                                                                                                                                                                                                                                                    | pass   |

## 4. Honest deferrals

Capacity-change and dependency-change detection (§21 Features list) are not separate triggers — the dependency graph is re-read fresh on every analysis, but there is no change-event feed; suggestions are rule-based text (no AI drafting, no one-click apply — approval + apply land in 3.9.18); schedule delta excludes linked items only (no re-estimation what-if); impact across multiple roadmaps is fully reported but the panel renders the first roadmap section only.
