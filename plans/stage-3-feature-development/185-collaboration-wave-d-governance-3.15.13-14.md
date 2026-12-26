# 185 — Stage 3.15 Wave D: Governance — Reviews & Approvals (3.15.13–3.15.14)

Migration: `20261225200000_collaboration_reviews` (deployed test+dev DBs).
Builds green (shared/api/web); API it green; E2E `collab-reviews.spec.ts`
green (msedge, serial).

## 3.15.13 Review Request Management

`ReviewRequest` + `ReviewRequestReviewer` models. Targets reuse the
comment taxonomy (targetType/targetId across artifact family, product
entities, tasks, projects). Lifecycle:
`DRAFT → REQUESTED → IN_REVIEW → CHANGES_REQUESTED / APPROVED / REJECTED / CANCELLED`.
`baseVersion` pins the target revision at creation (entity/task
`version`, artifact `currentVersion`); DTOs expose `currentVersion` +
`stale` so UIs can flag drift. Resubmission after changes-requested
re-pins the version and resets reviewer responses.

- Create: member role ≥ editor-equivalent (viewer/guest 403, outsider
  404); every reviewer must be a workspace member (400 otherwise — no
  outsider exposure).
- Submit (requester or editor+): notifies reviewers
  (`review.requested` Notifications), audits `review.requested`,
  broadcasts to the artifact room.
- Respond: assigned reviewers only. Approve is per-reviewer; review
  becomes APPROVED only when **all** reviewers approve (quorum = all).
  Request-changes/reject set review status immediately; reject requires
  a reason (400 without). Decisions notify the requester
  (`review.decided`) and are audited.
- `GET .../reviews/pending-mine` powers the Review Inbox (due-date order).

## 3.15.14 Approval & Governance Integration

Governance mirrors the existing `ApprovalsService` rules rather than
duplicating its staged-change machinery:

- Self-approval restriction read from workspace settings
  (`approval.selfApproval === "restrict"`, same key as
  `ApprovalsService.selfApprovalRestricted`): requester-as-reviewer is
  refused when restricted.
- Approving with `expectedBaseVersion` ≠ current target version → 409
  `VERSION_CONFLICT`; approving after the target moved past the pinned
  `baseVersion` → 409 "resubmit to revalidate". Stale approvals are
  structurally refused.
- Agents may _prepare_ requests (`preparedByAgentRunId` recorded);
  approval identity is always the authenticated human session — there is
  no API path for an agent identity to approve.
- Full audit trail (`review.created/requested/started/approved/
changes_requested/rejected/cancelled`) with actor + note evidence.

UI: `ReviewPanel` in the collaboration panel Reviews slot — create
draft (title + member picker), submit/start/approve/request-changes/
reject/cancel per role, stale banner, live updates via room events.

## Known limitations

- Review completion does not auto-apply content changes (reviews gate
  human decisions; the staged-change apply path stays with
  `ApprovalsService` for artifact edits). `approvalRequestId` column is
  reserved for explicit linking.
- Multi-reviewer quorum is "all assigned" (no n-of-m policy yet).
- Reminder notifications fire on submit/decision events; scheduled
  due-date reminders await a job runner (noted for 3.15.23).
