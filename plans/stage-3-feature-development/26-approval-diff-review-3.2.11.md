# Subphase 3.2.11 — Human Approval and Diff Review in the Panel

Status: **Done (Dec 17, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.11.
Depends on 3.2.10. Rule enforced throughout: the panel reuses the Stage 2 `ApprovalsService` engine and endpoints — no parallel approval system, no direct canonical writes from the UI.

## What shipped

- **Decision history endpoint**: `GET /approvals/:id/history` returns the audit trail for one approval (rows keyed by approval id or its staged-change id, ascending), as `ApprovalHistoryEventDto[]` (shared contract `approvalHistoryEventSchema`). Member-only via the existing `loadApproval` access check; outsiders get 404.
- **Web approvals client** (`apps/web/src/lib/api/approvals.ts`): get/list/history/submit/approve(expectedBaseVersion, note)/apply/reject/request-revision.
- **`ApprovalCard`** in run bubbles (`approval-card.tsx`): loads the approval (resolving a staged-change id through the project list when the run metadata carries one), shows state chip, affected artifact (opens in IDE), preview/note, an expandable **Before/after diff** (full before/after plus added/removed lines), an expandable **History** timeline from the new endpoint, a decision-note field, and state-appropriate actions: DRAFT → Submit for review; SUBMITTED/UNDER_REVIEW → Approve & apply / Reject / Request revision; APPROVED → Apply approved change; terminal states explain themselves. Actions stay bound to `baseVersion`; stale-version conflicts surface a "refresh to see current state" notice instead of a raw error.
- **Bulk review in the panel**: a PENDING APPROVALS section lists DRAFT/SUBMITTED/UNDER_REVIEW/APPROVED proposals with checkboxes. Approve-selected submits drafts first, then approves each against its own base version; reject-selected submits drafts then rejects. Execution is sequential with per-item outcomes in a status line ("Approved 2 of 3 selected. Failed: …") — never an atomic pretend-all. The status line renders outside the pending-only conditional so it survives the last item leaving the list.

## Tests (Dec 17, 2026)

- API "Subphase 3.2.11" in `main.test.ts`: `change.propose` stages against an ACTIVE artifact; history contains `approval.created` + `change.staged`, gains `approval.submitted` after submit (ordered after creation); outsider 404 on both approval and history; rejection leaves canonical content byte-identical (`locked v1`) and records `approval.rejected`. Stale-version and approval-policy semantics remain covered by the Stage 2 approval tests (2.7/2.11).
- E2E `tests/e2e/approval-review.spec.ts`: two agent proposals staged via API; the panel lists both under PENDING APPROVALS (2); bulk-approve applies the launch-brief change (verified via API content); bulk-reject preserves the pricing note's canonical content.

## Verification (Dec 17, 2026)

- Shared/api/web typecheck pass; api lint clean; web lint 0 errors (9 pre-existing warnings); full build 15/15 (web rebuilt after the bulk-result placement fix).
- Note: Playwright serves `next start` + api `dist`, so E2E requires a fresh `pnpm build` after source edits — a stale dist was the root cause of the first two E2E failures in this subphase (missing section, then missing history endpoint), not product code.

## Limits carried forward

- The in-bubble card appears when a run result carries a staged approval/change id (plan execution via `artifact.update_draft`, `change.propose`). The test provider's canned panel plan only creates drafts, so card-in-bubble rendering is code- and API-proven but not exercised end-to-end in the panel yet; the bulk-review path that shares the same endpoints is E2E-proven. Live provider plans (3.2.13) will exercise the card in situ.
- Bulk review is client-sequential (per-item calls); partial failure is reported per item and earlier successes stay applied — honest, not transactional.
- Approval-card history loads on demand per card; no polling.
