# Stage 3.2 — AI Chat: Ask, Plan, Agent (Overview)

Status: **Superseded by `15-ai-chat-3.2-plan.md` (16 subphases, user-locked Dec 15, 2026). This file stays as gap analysis. No code until user sends 3.2.1.**
Date: Dec 15, 2026. Prerequisite met: Stage 3.1 done (see `docs/10-stage3-1-handoff/03-final-stage31-check.md`).

User decision this turn: 3.1 Definition of Done and handoff text accepted; next feature is 3.2. The user text also fixes scope rules: no Document Studio, no Canvas, no Roadmap editor, no Research automation, no specialized Requirement editor, no Presentation editor, no multi-agent orchestration, no real-time collaboration in this feature. 3.2 must extend the 3.1.5 panel, not build a separate chat app.

## 1. Vision lock (docs/06-vision-v1/02 + 06)

- Integrated AI chat = P0 (capabilities 3, 5–7).
- **Ask = read-only answers.**
- **Plan = proposed steps first.** The user sees the plan before anything runs.
- **Agent = execute approved steps.** Only after the user approves the plan.
- Principle (locked): AI proposes and drafts. Humans approve consequential product decisions. No autonomous promise.
- Answers cite Brain sources or say a fact is missing (`docs/06-vision-v1/02` §2, capability 67).

## 2. What exists today (verified in code)

### Frontend panel (3.1.5)

- `apps/web/src/components/ide/assistant/assistant-panel.tsx` — Ask/Plan/Agent tabs, model label fixed to "Test provider", reference chips (active tab auto-included, Attach active, Attach selection, max 6), quick prompts, history capped at 40 messages.
- `apps/web/src/features/ide/hooks/use-ide-assistant.ts` — `stepsFor()` builds fixed read-only steps in **every** mode: `workspace.read`, `project.read`, `product_entity.read` / `artifact.read` per reference, `knowledge.search` with prompt + selection. Comment in code admits Agent mode invents no write.
- History and references save in browser storage only (`framelyt-assistant-v1:<ws>:<proj>`). No server conversation record.
- Replies are run-state text ("Completed. N authorized tool call(s) ran."), not model text. No token stream.

### Backend runtime (Stage 2)

- `AgentService.createRun / createAsyncRun` (`apps/api/src/agent/agent.service.ts`): caller sends validated `steps` (tool + input). Runtime executes in order, max 10 steps, 10 s per step, events persisted, cancel checked between steps. Mode rule: ASK/PLAN write attempts fail; AGENT may call write tools.
- `ToolsService` (`apps/api/src/agent/tools.service.ts`): 8 tools with permission map. Writes only in AGENT mode: `artifact.create_draft`, `artifact.update_draft` (DRAFT artifacts only, staged for approval; ACTIVE blocked). No APPROVE/PUBLISH/EXTERNAL_ACCESS permission exists.
- Approvals (2.11): agent write creates a DRAFT `ApprovalRequest`; submit → approve → apply is human-only in Overview.
- `AgentRun` model (`schema.prisma` line 275): id, projectId, workspaceId, mode, state, prompt, model, toolCallCount, error, resultJson, cancelRequested, createdBy. **No conversation/message model exists.**

### AI gateway and context engine

- `packages/ai-core`: `AiProvider` interface has `generate`, `stream`, `generateStructured`, and `callTools`. OpenAI-compatible adapter exists over fetch; Anthropic/Google are stubs that fail cleanly. `callTools` on the real adapter currently ignores tools and just calls `generate`. Test provider is the default when no key exists.
- `AiGatewayService` (`apps/api/src/ai/ai.service.ts`): `/ai/models` and `/ai/generate` only. No chat endpoint, no tool-calling orchestration.
- `ContextService.buildContext` (2.5): builds system + user prompt with priority order (selected entity/artifact → decisions → entities → keyword evidence → history), fences untrusted text, scans injection phrases, masks emails/numbers, enforces a token budget, reports uncertainty (low/medium/high) and source list. Audit row written. It never calls a model.
- `/projects/:id/context` endpoint exists. The IDE panel does not call it today; it sends steps instead.

## 3. The gap 3.2 must close

1. **No model chooses steps.** The browser sends fixed steps. 3.2 needs a server-side chat service that: builds context (2.5), calls the model, and (for Plan/Agent) turns the model reply into validated tool steps.
2. **No real provider on this machine.** No `OPENAI_API_KEY` in local env. Design must keep the test provider working for tests and make the real key a config-only switch (same pattern as 1.9).
3. **No server conversation history.** Browser-only history dies with the browser and cannot be audited. 3.2 needs a small server record (see §5).
4. **Plan mode today = Ask with a different label.** 3.2 must make Plan real: model proposes steps → user sees them → user approves → runtime runs them (this is the vision lock).
5. **Agent mode today cannot propose a change from the panel.** 3.2 must let an approved Agent plan call `artifact.update_draft` etc. through the existing sandbox + approvals. No new write path.
6. **Answers do not cite sources.** 3.2 Ask must return model text grounded in the 2.5 context, with the source list shown, and must say when evidence is missing (uncertainty = high).

## 4. Boundaries (what 3.2 is NOT)

- Not Document Studio (Feature 4), not Canvas (6), not Roadmap (9), not Research automation (5), not Requirement editor (8), not Presentations (13). User text §16.
- Not multi-agent orchestration. One model, one run, fixed tool set. Specialist agents (vision 21–37) come later on this same runtime.
- Not real-time collaboration. One user per chat.
- Not a new IDE. Panel stays in the right dock; editor registry and command registry from 3.1 are the extension points.
- No direct artifact writes by AI. All writes stay staged → approval → apply (2.7/2.11, unchanged).
- No semantic search claim. Evidence retrieval stays keyword (2.4) until embeddings exist.

## 5. Target design (for subphase plans to lock)

### Server: one chat service, three modes

New backend surface (smallest honest build):

- `POST /projects/:id/chat` — body: `mode` (ASK | PLAN | AGENT), `prompt`, optional reference ids (artifact/entity), optional `conversationId`, optional `approvedPlanSteps` (Agent only).
  - ASK: build context (2.5) → model `generate` → return text + sources + uncertainty. Read-only. No run created (or a light run record, see below).
  - PLAN: build context → model proposes steps in a strict JSON shape (`generateStructured`) → validate each step against the tool registry and mode rules → return the plan. **Nothing executes.** Plan is stored so the user can approve it in the next call.
  - AGENT: requires an approved plan id (or `approvedPlanSteps` that match a stored plan). Executes through the existing `AgentService` runtime. Write tools allowed; results staged as today.
- Model call goes through `AiGatewayService`. Test provider must produce a valid structured plan in tests (extend `TestAiProvider.callTools`/structured path deterministically — same input, same plan — never fake success for real providers).
- Real provider: `callTools` on OpenAI-compatible must send real tool definitions and parse `tool_calls`. Until a key exists this path is coded and unit-tested with a mocked fetch, **not** live-claimed.

### Data: conversation record (one new table pair, decided by subphase 3.2.1)

- `ChatConversation`: id, projectId, workspaceId, createdBy, title (from first prompt), createdAt/updatedAt.
- `ChatMessage`: id, conversationId, role (USER | ASSISTANT), mode, content, runId (nullable), sourcesJson (context sources used), planJson (nullable, for PLAN replies), createdAt.
- Agent runs link by `runId`. Approvals stay as-is.
- Migration via Prisma (SQLite). Browser history (3.1.5) is replaced by server history; the panel loads the active conversation from the API. Old browser key is retired, not migrated silently (note it in the subphase).

### Frontend panel upgrade (same right dock)

- Ask: real model text, source chips under each answer (title + version), "missing evidence" line when uncertainty is high. Clicking a source opens its tab (existing 3.1.7/3.1.4 path).
- Plan: shows the proposed steps as a readable list (tool name in plain words + target title), with **Approve plan** and **Edit/Discard** actions. Approve switches the panel to Agent execution of exactly those steps.
- Agent: runs the approved plan, streams existing run events, links created approvals ("Review in Overview", same as 3.1.10).
- Model selector: shows the active provider honestly ("Test provider" until a key is set; real model name from `/ai/models` when configured).
- Citations: every factual claim in Ask is expected to cite a context source; UI shows the source list. No citation enforcement claim beyond "sources used" display (honest limit).

### Safety rules (unchanged from Stage 2, restated)

- Every endpoint: AuthGuard + project membership (outsider 404, viewer 403 on send).
- Mode rules enforced server-side, never in the browser: ASK/PLAN cannot execute write tools; PLAN executes nothing; AGENT executes only an approved plan.
- Plan validation: unknown tool, bad input, or write tool in PLAN → 400/403 with plain error. Max steps = existing runtime limit (10).
- Prompt-injection and masking from 2.5 stays in force for all model input.
- Audit: existing `context.built` + run audit rows; chat sends add one audit action per send.

## 6. Subphase plan (proposed; user sends them one by one)

| Sub   | Work                                                                                                                                                                                    | Key rules                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 3.2.1 | Chat data model + API skeleton: conversation/message tables, `POST /projects/:id/chat` ASK path only (context → generate → text + sources). Test provider default.                      | Outsider 404, viewer 403. No plan, no agent yet.                       |
| 3.2.2 | Panel Ask upgrade: server history replaces browser storage, source chips open tabs, missing-evidence line, model label from `/ai/models`.                                               | Old browser key retired with a note. No fake streaming.                |
| 3.2.3 | PLAN mode: structured plan from model, server validation against tool registry, plan stored on the message, panel shows steps with Approve/Discard. Discard executes nothing.           | Write tool in a PLAN reply = rejected plan, plain error.               |
| 3.2.4 | AGENT execution of approved plans: approve → existing runtime run → staged change → approval link in panel. Cancel/retry reuse 3.1.10 paths.                                            | Only a stored, approved plan runs. No browser-built steps.             |
| 3.2.5 | Real provider tool-calling: OpenAI-compatible `callTools` sends tool definitions, parses calls; mocked-fetch unit tests. Live key test only if user provides a key.                     | Never claim live success without a key. Test provider stays for tests. |
| 3.2.6 | Streaming answers (if provider supports): token stream into the panel; buffered fallback stated honestly.                                                                               | No fake per-token theater when the provider buffers.                   |
| 3.2.7 | UX + accessibility pass on the upgraded panel: focus trap already from 3.1.11, aria-live for streaming/plan states, keyboard approve flow.                                              | Axe gate stays green.                                                  |
| 3.2.8 | Integration + validation: full StudyLoop chat journey E2E (Ask with sources → Plan → approve → Agent stages change → approval applies), outsider checks, perf spot-check, handoff docs. | No claim without a seen screen or a passed test.                       |

Subphase count may change when the user sends 3.2.1. This overview does not lock 8.

## 7. Risks and honest limits

- **No real key here:** real-provider behavior cannot be live-proven on this machine. 3.2 proves the loop with the test provider and mocked-fetch unit tests; the live claim waits for a user key.
- **Model plans can be wrong:** validation rejects bad shapes, but a valid-yet-wrong plan is possible. That is why PLAN shows steps before execution and writes stay staged.
- **Cost/latency:** each ASK/PLAN is one model call plus context build. Token budget from 2.5 applies. No new billing claim.
- **History migration:** switching from browser storage to server history means old local chats disappear from the panel. Recorded, not hidden.

## 8. Gate for 3.2

Each subphase: its own plan file in this folder, implement, integrate, test, update tracker. 3.2 is done only when the StudyLoop chat journey passes through the real panel (Ask cited → Plan shown → approved → Agent stages → approval applies), outsider isolation holds, and all gates pass (build, typecheck, lint, tests, E2E, secret scan).

## 9. Next step

User sends 3.2.1 (or edits this plan). No coding before that.
