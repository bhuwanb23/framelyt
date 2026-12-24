# 166 — Change request management (Stage 3.11.12)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §16 (3.11.12). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.12. Serena/Headroom absent in-agent (per-wave check; bounded fallback, logs `brag-output\work\req311-wavel-*`).

## §1 Verdict

Gate **passed**: change requests are created (CHG-key sequencing), revised (version-checked, working states only), reviewed (assigned-reviewer-only approval with separation of duties), and tracked through the full 10-state lifecycle — independently from any product modification. Operations and impact-assessment shapes (frozen in Wave A) round-trip verbatim.

## §2 Design

- Frozen Wave A contracts used as-is (status enum + transition table, operation/impact schemas, create/update/transition inputs, DTO); one addition: `changeRequestListQuerySchema` (`{status?}`).
- `ChangeRequestsService` over the Wave B `change_requests` table: same-project validation for initiating decision/targets/operation targets (400 foreign), CHG max-scan sequencing, revision restriction to DRAFT/ANALYZING/REJECTED, guarded transitions (400 invalid / 409 stale), APPROVED reviewer-only + SoD, audit via frozen CHANGE_EVENTS.
- Transitions only record tracking status: APPLYING/APPLIED mutate nothing (by design — detection/impact/application are 3.11.13+).
- UI: changes panel (create form, lifecycle next-action buttons per row) + assistant "Generate change proposal" creates a draft from the selected decision.

## §3 Tests / gate

| Check                          | Result                                                                                                                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shared/api builds              | clean                                                                                                                                                                                                                                                               |
| web build                      | clean                                                                                                                                                                                                                                                               |
| typecheck                      | 21/21                                                                                                                                                                                                                                                               |
| E2E `decision-changes.spec.ts` | 1 passed after 1 spec correction (reviewer-only 403 precedes SoD 400 when a reviewer is assigned — both denials correct): CHG-001 sequence, foreign-target 400, revise+stale 409, full lifecycle to APPLIED, terminal 400, viewer 403, outsider 404, UI create/list |

## §4 Honest deferrals

- No application engine: APPLIED is a tracking state; operations are stored, never executed (3.11.16).
- No change detection/impact computation (3.11.13/3.11.14); impactAssessment is recorded verbatim by humans/API clients.
- CHG sequencing is max-scan (SQLite single-writer assumption, same documented caveat as DEC keys).
- Operations editing UI is JSON-free minimal (create form title/reason only; operations via API).
