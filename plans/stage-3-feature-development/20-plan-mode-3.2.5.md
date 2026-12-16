# Subphase 3.2.5 — Plan Mode (Locked)

Status: Done.
Built Dec 16, 2026. Plan file 15 holds the 16-step roadmap.

## Objective

Plan Mode turns a request into a structured, editable plan. Nothing runs and no approved product state changes until a person approves the plan and then runs it with Agent.

## Plan structure (shared contract, packages/shared/src/ai-chat.ts)

Each step: `id`, `objective`, `dependencies` (earlier step ids only), `requiredTools`, `expectedOutput`, `risks`, `completionCondition`, `effort: { estimate, uncertainty }`, optional `toolInput`. The plan also has a `summary`, `assumptions`, and `risks`. Max 10 steps. Plan status: PROPOSED, APPROVED, or DISCARDED. It lives on the assistant message (planJson + planStatus).

## What exists now (checked in code)

- Chat tables already had `planJson`, `planStatus`, and `runId` from 3.2.2 (schema and migration stayed as they are). The panel did not read them yet.
- 3.2.1 accepted PLAN as a plain 400. 3.2.4 accepted ASK only.
- No structured model call. No plan validation. No plan endpoints. No UI card.
- Agent runtime (2.6) and the tool registry (2.6/2.7) stay as they are. `ToolsService` is the single permission and mode check. WRITE_TOOL_NAMES is rejected outside AGENT.

## Build (smallest honest slice)

### Server

- New shared plan schema and `chatPlanSchema` (strict, per-field). `chatMessageDto.plan` is the typed plan. `planStatus` is nullable, PROPOSED until a person approves.
- `AiGatewayService.generateStructured` added: returns parsed JSON plus usage. Errors map to plain 400. Usage is logged, prompt text is not.
- Test provider `generateStructured` returns a deterministic fake plan (three steps, a dependent step, a write step, toolInput). Real providers return real JSON. No fake plan for real providers.
- `ChatService` PLAN path: 2.5 context → `generateStructured` → validate → store user + assistant turn (plan, PROPOSED) → audit. No tools run. ASK stays as it is (generate, read-only).
- `ChatService` plan actions (member+):
  - PATCH /messages/:id/plan: edit a plan. Revalidates. An approved plan goes back to PROPOSED, so it needs a fresh approval.
  - POST /messages/:id/plan/approve: sets APPROVED, audits.
  - POST /messages/:id/plan/discard: sets DISCARDED, audits. Nothing runs.
  - POST /messages/:id/plan/execute: only from APPROVED. Builds Agent steps from each step's first tool and its `toolInput` (with clear messages for missing query/entityId/artifact id/title). Calls the existing `AgentService.createRun` in AGENT mode and records the run id on the message.
- Validation before storage: duplicate ids, unknown tool names (against the tool registry), unknown dependencies, self-dependencies, dependency cycles, more than 10 steps. Invalid plans get a 400 and are not stored.
- Module wiring: ChatModule imports AgentModule (for the run).

### Panel

- New `plan-card.tsx`: status label (Proposed / Approved / Discarded), summary, assumptions, plan risks, and every step field (objective, dependencies, required tools, expected output, risks, done when, effort with uncertainty). Notes that a write tool only stages a draft that still needs human approval.
- Edit mode: modify any field, reorder steps (up/down), remove a step, add a step, edit assumptions and plan risks, then save. Editing an approved plan returns it to PROPOSED.
- Actions: Approve plan (shown when not approved), Run with Agent (shown when approved), Edit plan, Discard plan. Run shows the Agent run id and result. Discard is not destructive to data; it only marks the plan.
- `useIdeAssistant`: ASK and PLAN both go to the server chat handler. Plan cards render `plan` + `planStatus` from stored rows. Edit/approve/discard/update use the new API clients and replace the message in the list. Run with Agent starts an Agent run and shows its result.
- Panel footer wording now says Plan drafts are saved per chat; Agent runs are not saved as chat turns yet (3.2.6).
- Keep the 3.2.3 features: markdown, source chips, Copy, Edit, Regenerate, Stop, @ and / menus, selected-text actions.

## Acceptance gate

1. API test PASS "Subphase 3.2.5": PLAN returns a plan with every field, PROPOSED, and no agent run and no new artifacts. Edit (modify, reorder, remove) is stored as PROPOSED. Unknown tool, unknown dependency, and cycle are 400. Execute before approval is 400; viewer approve is 403; outsider approve is 404. Approve then run with Agent completes and creates only a DRAFT artifact; the approved artifact stays at version 1. Discard then execute is 400.
2. E2E PASS `plan-mode.spec.ts`: in the panel, Plan mode returns a plan card with all fields. Editing a step saves it. Approve shows Approved. Nothing was created before the run. Run with Agent completes; the only artifact is DRAFT.
3. Full gates PASS Dec 16, 2026: format, build 15/15, typecheck 21/21, lint 15/15 (9 pre-existing warnings), package tests 30/30 (API 28, incl. new 3.2.5 test), E2E 19/19, secret scan 341 files.

## Boundaries

- Plan Mode does not run tools. It only writes the proposal. Agent execution needs an approval first and is still the 2.6 runtime, until 3.2.6 does the "convert plan to agent" as its own subphase.
- No token streaming. No web research. No semantic search (stays 400). Plan storage has no branch (parentId stays unused).
- The 3.2.1 test wording changed: PLAN now returns a plan, AGENT still 400 with the 3.2.6 note.

## Next step

User sends 3.2.6 (Agent Mode).
