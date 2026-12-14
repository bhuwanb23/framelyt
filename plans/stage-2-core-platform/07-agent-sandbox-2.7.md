# Subphase 2.7: Agent Sandbox and Permissions

User text received Dec 14, 2026. Goal: agents work without compromising approved information or user data.

## Scope as sent

- Logical artifact sandbox for Stage 2. Agents operate on drafts and proposed changes. No containers.
- Permissions: READ, CREATE_DRAFT, EDIT_DRAFT, PROPOSE_CHANGE, APPROVE_CHANGE, PUBLISH, EXTERNAL_ACCESS. Proposing never grants approval authority.
- Tool authorization checks: identity, membership, project access, mode, tool permission, target resource.
- Change staging: proposed change, target artifact, expected base version, preview, approval requirement.
- Resource limits: max steps, max runtime, model usage budget, concurrent run limits, tool call limits.
- Tests: cross-workspace access, unauthorized publishing, prompt injection, argument manipulation, excessive execution, stale approval.

## Build decisions (this repo)

- Permission enum added in shared (`agentPermissionSchema`). Tool map: reads need READ. create_draft needs CREATE_DRAFT. update_draft needs EDIT_DRAFT. No tool holds APPROVE_CHANGE, PUBLISH, or EXTERNAL_ACCESS in 2.7. A tool that needs one fails closed with 403.
- One guard in front of every tool call: identity present, project access checked once, mode checked, permission checked, target project checked. Target checks already existed per tool (2.6). 2.7 adds the central permission map and the per-call target re-check for reads and writes.
- Staged changes: new `staged_changes` table. A draft edit by an agent writes a staged change row (target artifact, base version, preview text, state PENDING, approval required true). The artifact itself is not changed by a staged edit. The existing direct draft edit tool stays for drafts the agent owns. Wait: to keep one clear rule, `artifact.update_draft` now stages instead of writing. The run result carries the staged change id.
- Approval: POST /staged-changes/:id/approve applies the staged content only if the base version still matches. Stale base returns 409. POST /staged-changes/:id/reject marks REJECTED. Both need a human member (never the agent). GET list per project.
- Publishing: no publish tool. An ACTIVE artifact update via tools returns 403. Tool arguments that try to set status ACTIVE or publish flags are stripped and the draft rule applies. Test covers the manipulation attempt.
- Limits: steps max 10 (2.6 schema), runtime 10 s per step (2.6), concurrent runs per user+project max 3 active (CREATED/QUEUED/RUNNING) - synchronous runs make this a guard in code, tested by direct create while a run is active via the cancel flag path. Model budget: caller-steps runs use no model, so budget is recorded as 0 in usage and the limit constant exists for later.
- Prompt injection: the 2.5 scan flags are reused. A run prompt with override phrases is flagged in the run result diagnostics. Evidence text never becomes instructions because steps are caller-supplied and validated.
- Audit rows: change.staged, change.approved, change.rejected.

## Acceptance gate

An agent cannot modify approved artifacts or access unauthorized workspace data.
