# Agent Runtime and Sandbox

Source: `apps/api/src/agent/`. Contracts: `packages/shared/src/agent.ts`, `staged-changes.ts`, `approvals.ts`.

## Modes

- ASK: read tools only. Any write tool fails the run. Nothing is created.
- PLAN: read tools only in 2.6. Mutation attempts fail the run the same way.
- AGENT: may create DRAFT artifacts and stage draft edits. Never approves, never publishes.

## Honest limit: no model tool-calling yet

The caller sends validated `steps` (tool + input) in the request. The runtime executes them in order. No AI model chooses tools in Stage 2. The test provider proves the plumbing only. Stage 3 must wire a real provider before any "agent reasoning" claim.

## Run rules

- Max 10 steps. 10 seconds per step. No auto-retry. Cancel flag checked before each step.
- Runs execute synchronously in the request. WAITING_FOR_APPROVAL state exists in the schema enum but 2.6 never enters it; the 2.11 approval flow is separate and human-driven.
- Every run stores events (STATE, TOOL_CALL, TOOL_RESULT, ERROR). Invalid tool input fails the run and keeps history.
- Create needs member role or up. Outsider create gives 404.

## Sandbox (2.7)

- Agent draft edits stage a change. The artifact does not change. Staging stores target, base version, preview, proposed content.
- Agents cannot stage edits to ACTIVE (approved) artifacts. Error: "cannot modify approved artifacts."
- Status or publish arguments from a tool call are ignored.
- Cross-project targets return 404 inside the run (run FAILED, nothing written).

## Approval flow (2.11)

1. Proposal creates DRAFT approval + linked staged change.
2. Requester submits. An owner/admin opening it moves SUBMITTED to UNDER_REVIEW.
3. Owner/admin approves. Service records APPROVED, re-checks role and world state, writes through the artifact service, marks APPLIED.
4. Reject, request-revision (back to DRAFT with note), cancel (requester only) are separate actions.
5. Duplicate decision gives 400. Stale base gives 409 and the request stays APPROVED. `POST /approvals/:id/apply` retries application from APPROVED.
6. Self-approval: workspace setting `approval.selfApproval` is `allow` (default) or `restrict`. Restrict blocks the requester from approving or rejecting their own request with 403.

Audit actions: change.staged, approval.created, approval.submitted, approval.under_review, approval.approved, approval.applied, approval.rejected, approval.revision_requested, approval.cancelled, approval.application_failed.

Old staged-change routes stay for 2.6/2.7 clients. They delegate to the same approval service. Rows created before 2.11 have no approval link and fail honestly with a "create a new proposal" message.
