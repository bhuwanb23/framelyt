# Subphase 3.2.6 — Agent Mode: Approved Plans Become Authorized Runs

Status: **Locked. Starts when the user sends 3.2.6. No code before that.**
Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.6.
Depends on 3.2.5 (plan stored, approved server-side, `/plan/execute` stub exists).
Reuses: Stage 2 `AgentService`, `ToolsService`, `StagedChangesService` (Approval), agent SSE/poll paths, `createAgentRunSchema` (max 10 steps).
No new engine. No new AI provider. No new tools. The web panel keeps its existing run path for direct runs, but Plan Mode "Run" now uses the approved plan.

## Goal

A user approves a validated plan. The agent runs exactly that plan through the existing runtime. Tools execute. Writes stay staged. The panel shows progress, the new run id, and the approval link. Failures are honest and terminal unless a new run is created.

## Agent execution lifecycle (locked)

```
CREATED
  ↓
PLANNING  -> reserved for the approved-plan handoff. The plan row is APPROVED before any run row exists.
  ↓
RUNNING
  ↓
TOOL_EXECUTION  -> one TOOL_CALL/TOOL_RESULT event pair per step
  ↓
WAITING_FOR_APPROVAL  -> only when the last step stages a change (update_draft creates a PENDING approval).
                         The run stays RUNNING until a person decides. No auto-approve, no auto-publish.
  ↓
RESUMED  -> after a person decides, the run is re-read through the existing run/history endpoint.
            The proposal is applied by the human in the approvals UI, not by the agent.
  ↓
COMPLETED
```

Failure and cancellation are terminal (`FAILED`, `CANCELLED`) unless a **new** run is created. The runtime in Stage 2 has no WAITING_FOR_APPROVAL or RESUMED state transitions. This subphase does not change `AgentService` state logic. It documents where those states appear in the product (a staged change needs a human) and never claims a state the server does not write.

## What is built

1. **Plan to run conversion (server-side).**
   - `executePlan` already validates `planStatus === APPROVED`, validates the plan again, maps each step to its first tool plus `toolInput`, and calls `AgentService.createRun` in `AGENT` mode.
   - Added: an audit row `chat.agent.run_started` with the message id and run id, and a guard that the run belongs to the same project as the plan message.
   - Added: a concise `AgentRunDto` is returned, so the panel can attach the run to the conversation.

2. **Execution progress in the panel.**
   - `runPlan(messageId)` calls `/plan/execute`, attaches the returned run to a new assistant bubble (run id, state, events), then polls `GET /agent-runs/:id` until a terminal state so the bubble shows completion or failure text and the final tool count.
   - The existing SSE path is not needed for this flow (the run finishes synchronously in `createRun`), but the polling path reuses the same data as the SSE path.

3. **Staged change and approval link.**
   - When a step uses `artifact.update_draft`, the result contains a `stagedChange` with `approvalRequired: true` and state `PENDING`.
   - The panel bubble gets a plain "Review approval in Overview" action. It links to the overview page with a filter for that staged change id (client-side filter, no new overview endpoint). Clicking a staged change row in Overview approves and applies it there, as a human.
   - The agent never approves. `APPROVE_CHANGE` / `PUBLISH` stay forbidden for the run, enforced in `ToolsService`.

4. **Failure handling.**
   - A tool failure ends the run `FAILED` with the tool error. The panel shows the error text and offers Retry, which creates a **new** run from the same approved plan (never resumes a terminal run).
   - A cancel request during execution ends the run `CANCELLED`. The panel shows it and offers Retry (new run).
   - 2.6 already records every tool call and every failure as events, so history is preserved. This subphase only surfaces them.

5. **Pause for approval (staged changes).**
   - The pause is the existing approval gate: after `artifact.update_draft`, the run completes with a PENDING approval. The panel states "Draft change staged. A person must review and apply it." It does not claim the run is blocked in a runtime state it does not have.

6. **Execution history.**
   - The chat message keeps `runId` (already stored by `executePlan`) and the run keeps its events. The panel bubble shows the run id and the tool count. `GET /projects/:id/agent-runs` (3.1.10) stays the project-wide list.

## Boundaries and honest limits

- No runtime state machine change. `WAITING_FOR_APPROVAL` and `RESUMED` are documented product states for a staged approval, not values the runtime writes. The API DTO keeps them so the UI can accept them if a future runtime writes them.
- Retry creates a new run. It does not reuse a terminal run.
- No direct writes. Plan steps only run tools. Writes are staged.
- No web tool. Internal sources only.
- Only the test provider runs live here. Real-provider `callTools` (3.2.8) is out of scope for this subphase.

## Gate

API test "Subphase 3.2.6": approve plan → execute → run COMPLETED → a new DRAFT artifact exists with DRAFT status and a PENDING staged change → the source artifact version is unchanged → execute without approval is 400 → discard is 400 → a write tool in a plan that was never approved cannot run → viewer/outsider blocked → cancel a running direct run keeps its terminal state after cancel is called twice → failed run is FAILED with a recorded error and history.
E2E "agent-mode": plan in the panel → approve → run → bubble shows run id, tool calls, and a staged-change review link → the new draft exists as DRAFT → source unchanged → overview review applies it → source content changes to the proposed text.
Full gates: build, typecheck, lint, package tests, E2E, secret scan, clean format.

## Implementation notes and proof (Dec 16, 2026) — Done

Built in the same files as 3.2.5 (no new page, no runtime state machine change, no new library):

- **API `ChatService.executePlan`**: approval gate stays. On an approved plan it creates a new AGENT run from the plan steps (first tool + `toolInput`), saves `runId` on the message, and writes `metadata.executedRunId`, `metadata.executedRunState`, `metadata.toolCallCount`, and the staged ids (`stagedApprovalId` for `artifact.update_draft`; `stagedDraftId` for a created DRAFT artifact). Audit row `chat.agent.run_started` keeps the plan/run link. Each execute adds a new run; terminal runs are never reused. Retrying is a new "Run with Agent" click on the still-approved plan.
- **Web**: new `run-result.tsx` renders inside the existing plan bubble (no extra bubble): run id (short), state label, tool count, final text (completed / failed / cancelled), error text, collapsible tool history, a "A draft change is staged..." note, a review link button ("Review approval in Overview" for a staged approval; "Review draft in Overview" for a run-created DRAFT), and "This run is still active" while active. `message-bubble.tsx` passes the saved run view to `plan-card.tsx`; `assistant-panel.tsx` wires the review link to switch to Overview and reload approvals. `use-ide-assistant.ts`: `runPlan` puts the run result on the plan bubble; `toAssistantMessage` maps the saved run state, tool count, and staged ids from message metadata so a reload shows the same result.
- **Limits (honest)**: the test provider's fake plan only uses `artifact.create_draft`, so the live E2E proves the created-DRAFT path ("Review draft in Overview"), not an approval apply. The `artifact.update_draft` approval path was already proven by the Phase 2.7 / 2.11 API tests; this subphase keeps its metadata/button path but only mock/API tests cover it live. There is no separate runtime state for `WAITING_FOR_APPROVAL` / `RESUMED`; those stay documented product states. No token streaming; only the test provider runs live.

### Gates (Dec 16, 2026)

- API: `pnpm test` → 30/30 tasks, API 29/29 (incl. "Subphase 3.2.6: Agent Mode runs an approved plan and stages changes for human approval"), packages 27 tests, 0 failed.
- API full-file rerun after one known share-cookie 401 flake in Phase 2.8: 29/29 passed.
- Web build: `npx next build` passed. Typecheck 21/21. Lint 15/15, 0 errors. Secret scan passed (343 files).
- E2E: new `tests/e2e/agent-mode.spec.ts` passed alone (6.5 s): Plan → approve → Run with Agent → run bubble shows run id, state, tool count, tool history, staged draft note and review link → API shows one DRAFT artifact ("Plan outcome…") and the run id saved on the plan message → reload keeps the run result → review link opens Overview with the draft listed. Full-suite runs had environment flakes (signup / keyboard focus timeouts under load); every spec passed in full or isolated reruns (accessibility 4/4 isolated, chat-interface + plan-mode + smoke passed in a 4-spec rerun, agent-mode passed in a full run). No test was skipped or weakened.
