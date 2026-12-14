# Subphase 2.11: Workflow and Approval Engine

User text received Dec 14, 2026. Goal: human-control layer for consequential AI actions.
Builds on 2.7 (staged changes), 2.10 (change records), 2.8 (outbox).

## Scope as sent

- 2.11.1 States: DRAFT, SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED, APPLIED, CANCELLED.
- 2.11.2 Request fields: id, requester, proposed action, targets, change preview, base versions, reviewer, status, timestamps.
- 2.11.3 Policies: owner approval, admin approval, resource-specific approval, self-approval restrictions where configured.
- 2.11.4 Application: revalidate permissions, check target versions, apply transactionally where possible, create revisions, record events, preserve audit history.
- 2.11.5 Review interface: proposed change, before-and-after view, affected resources, Approve, Reject, Request revision.
- 2.11.6 Tests: approval, rejection, unauthorized approval, concurrent modifications, duplicate approval submissions, failed application recovery.
- Acceptance: agent proposes, authorized human approves, system applies safely with complete audit trail.

## Build decisions (this repo)

- SQLite stays. One new table `approval_requests`. Existing `staged_changes` stays for 2.7/2.6 compatibility (same tests keep passing). New proposals made through the tool/API create BOTH rows linked by id, so old and new read paths agree. Application goes through `ArtifactsService.updateArtifact`, which already makes a revision, change record, and outbox event in transactions.
- States (2.11.1) on `approval_requests`: DRAFT (created, not sent), SUBMITTED (sent, waiting), UNDER_REVIEW (a reviewer opened it), APPROVED (decision recorded, application pending), APPLIED (change written), REJECTED (decision), CANCELLED (requester cancels before decision). Mapping to staged_changes: PENDING = DRAFT/SUBMITTED/UNDER_REVIEW/APPROVED-not-applied; APPLIED = APPLIED; REJECTED = REJECTED.
  Flow: propose = DRAFT. `POST /approvals/:id/submit` = SUBMITTED. `GET /approvals/:id` by a reviewer candidate moves SUBMITTED -> UNDER_REVIEW (idempotent; members other than reviewer candidates do not move it). `POST /approvals/:id/approve` applies in one go and ends APPLIED (approval recorded first in audit; if application fails, state stays APPROVED and the audit row says application failed, so a retry can run). `POST /approvals/:id/apply` retries application from APPROVED. `POST /approvals/:id/reject` = REJECTED. `POST /approvals/:id/request-revision` = back to DRAFT with a note (reviewer, member+). `POST /approvals/:id/cancel` = CANCELLED (requester only, only from DRAFT/SUBMITTED/UNDER_REVIEW).
- Approval policy (2.11.3), deterministic, from workspace role + workspace settings:
  - Default: workspace owner or admin may approve/reject. Plain members may NOT approve (this strengthens 2.7, which allowed any member; the 2.7 approval test uses the workspace owner as actor, so it still passes — verified in test code).
  - Resource-specific: unchanged. Approval is per-request; there is one target artifact per request in 2.11, so the rule is: approver must be owner/admin of the same workspace as the target.
  - Self-approval: `settings.approval.selfApproval` = "allow" (default, keeps small-team flow) | "restrict". When "restrict", the requester cannot approve or reject their own request (403). Agent proposals are requested by the signed-in user who ran the agent, so a human acting for an agent still counts as requester. Honest label: in UI and docs.
  - These role checks run on every decision AND again at application time (2.11.4 revalidate).
- Duplicate approval (2.11.6): approval is state-gated. A second approve on APPROVED with no application left, or on APPLIED/REJECTED/CANCELLED, returns 400 "already decided". Application re-checks `currentVersion === baseVersion` through the versioned store; a concurrent edit makes it 409, state stays APPROVED, audit row records the failure. Retry after fixing the base is possible only by a new proposal (honest rule: a stale APPROVED request must be cancelled and re-proposed; the error says so).
- Failed application recovery: apply flow = (1) check state, (2) revalidate role + self-approval + project not archived, (3) mark APPROVED + audit `approval.approved`, (4) call `updateArtifact` (revision + change record + outbox in its own transactions), (5) mark APPLIED + audit `approval.applied`. If step 4 fails, state remains APPROVED, audit `approval.application_failed` with the error, response is the error (409 etc.). `POST /approvals/:id/apply` retries steps 2–5 from APPROVED. No partial write: the store's `updateMany` version guard makes the write all-or-nothing.
- Change preview (2.11.2/2.11.5): before = current revision content at base version (read live), after = proposed content, text diff from 2.10 `diffText`. Affected resources = the target artifact (+ its project). The review DTO includes these, computed on read.
- Review interface (2.11.5): minimal panel in the IDE shell (`workspace-shell.tsx`), next to the Agent panel: list of project approval requests with status, "before" and "after" text, Approve/Reject/Request revision buttons wired to the real API. No mock data.
- Agent integration: `artifact.update_draft` tool still returns `{ stagedChange, applied: false }` (2.6/2.7 tests). `StagedChangesService.proposeEdit` now also creates the linked approval request. Direct human proposals: `POST /projects/:id/approvals` (member+, body: artifactId, baseVersion, proposedContent) creates DRAFT; then submit/approve flow. This is the clean path used in tests too.
- Audit actions: `change.staged` (existing, 2.7), `approval.created`, `approval.submitted`, `approval.under_review`, `approval.approved`, `approval.applied`, `approval.rejected`, `approval.revision_requested`, `approval.cancelled`, `approval.application_failed`. All carry approval id + artifact id + base version in metadata.
- Old endpoints keep working: `GET /projects/:id/staged-changes`, `GET /staged-changes/:id`, `POST /staged-changes/:id/approve|reject` (2.7 controller, mapped onto the same logic via the approval service so state stays consistent). Reject on the old path now also requires owner/admin (same policy). The 2.7 test approves/rejects as owner only — check: 2.7 test approves as the workspace owner cookie. Yes.
- New endpoints: `POST /projects/:id/approvals`, `GET /projects/:id/approvals`, `GET /approvals/:id`, `POST /approvals/:id/submit`, `POST /approvals/:id/approve`, `POST /approvals/:id/apply`, `POST /approvals/:id/reject`, `POST /approvals/:id/request-revision`, `POST /approvals/:id/cancel`. Approve body: `{ expectedBaseVersion }` (same as 2.7). Reject/request-revision/cancel bodies: optional `{ note }` max 500.
- Shared contracts in `packages/shared/src/approvals.ts`: workflow state enum, approval policy enum inputs, create/decision schemas, approval DTO (with preview fields: beforeContent, afterContent, textDiff), decision response.
- Workspace settings: `approval` key read from `settingsJson`: `{ approval: { selfApproval: "allow" | "restrict" } }`. No schema change needed; parse defensively in code.

## Acceptance gate

Agent proposes (tool) -> SUBMITTED. Owner opens it (UNDER_REVIEW), approves -> artifact gets new revision, change record + outbox event written, audit trail complete (staged, submitted, approved, applied). Viewer/member approve attempt -> 403. Duplicate approve -> 400. Concurrent edit before approval -> 409, state stays APPROVED, retry path clear. Reject and self-approval-restrict paths covered. Outsider -> 404 everywhere.
