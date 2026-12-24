# 165 — Lifecycle & governance (Stage 3.11.11)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §15 (3.11.11). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.11. Serena/Headroom absent in-agent (per-wave check; bounded fallback, logs `brag-output\work\req311-wavek-*`).

## §1 Verdict

Gate **passed**: transitions respect the frozen table (invalid jumps 400, stale versions 409), only the assigned reviewer may decide (403 otherwise), requesters cannot approve their own decisions (separation of duties 400), request-changes loops back to PROPOSED, and APPROVED decisions reject material rewrites (409) while allowing non-material clarification edits — all revisioned and audited.

## §2 Design

- Frozen Wave A contracts used as-is (`DECISION_LIFECYCLE_TRANSITIONS`, transition input `{action, expectedVersion, note}`, review DTO/create input); one addition: `decideDecisionReviewInputSchema` (APPROVED | CHANGES_REQUESTED | REJECTED).
- `DecisionsLifecycleService`: transition() validates table + SoD + assigned-reviewer-only approve/reject, stamps `approvedBy`, version-checked update + revision (`lifecycle:FROM->TO`) + mapped audit event (submitted/approved/rejected/superseded/updated). createReview() inserts PENDING review AND assigns payload `reviewerId` (revisioned). decideReview() requires IN_REVIEW + reviewer identity, drives lifecycle (APPROVED w/ SoD, CHANGES_REQUESTED→PROPOSED, REJECTED→REJECTED).
- APPROVED immutability in `DecisionsService.updateDecision`: material fields = title/question/choice/category/description/selectedAlternativeId (only when changed); rationale/assumptions/dates/owner edits remain allowed.
- UI: workbench lifecycle section — allowed-transition buttons, APPROVED immutability notice, reviewer assignment input, pending-review decide buttons.

## §3 Tests / gate

| Check                            | Result                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| shared/api builds                | clean                                                                                                                                                                          |
| web build                        | clean                                                                                                                                                                          |
| typecheck                        | 21/21                                                                                                                                                                          |
| E2E `decision-lifecycle.spec.ts` | 1 passed first try (invalid jump 400, stale 409, reviewer-only decide 403s, SoD 400, request-changes loop, immutability 409 vs benign 200, viewer 403/outsider 404, UI submit) |

## §4 Honest deferrals

- Reviewer assignment UI takes a raw user ID (no member picker yet); API-side any-member may be assigned (membership of reviewerId not verified beyond schema — assignment to a non-member surfaces as an undecidable review).
- No multi-reviewer quorum; one active decision flow at a time (latest PENDING review decides).
- Review conditions are recorded (payload) but not enforced as approval checklist items.
