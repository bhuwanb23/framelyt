# Stage 3.2 — AI Chat: Ask, Plan & Agent (Locked Plan, 16 Subphases)

Status: **Plan locked by user text, Dec 15, 2026. No code until user sends 3.2.1.**
Supersedes the 8-subphase proposal in `14-ai-chat-3.2-overview.md` (§6). File 14 stays as gap analysis.

## 0. Goal and vision lock

Turn the 3.1.5 assistant panel into the AI working environment on top of Stage 2 (Context Engine 2.5, Agent Runtime 2.6/2.7, Product Brain 2.2, Approvals 2.11). Same right dock, no separate chat app.

- **Ask = read-only answers** with sources, or a clear missing-evidence line.
- **Plan = proposed steps first.** User sees and approves them. Nothing runs before approval.
- **Agent = execute the approved plan** through the existing runtime. Writes stay staged → approval → apply. No direct writes, no approve/publish power for the AI (existing `AGENT_FORBIDDEN_PERMISSIONS`, unchanged).
- One model, one run, one fixed tool set. No multi-agent orchestration in 3.2 (user §16, Stage 3.1 handoff).
- External research needs a connected web tool. **No web tool exists today** (tool list below is internal only). 3.2 must say "internal sources only" honestly. Live web research belongs to Research Agent / Integrations, and needs a key and a source policy first.

## 1. Verified current state (checked in code, Dec 15, 2026)

| Piece                     | State                                                                                                                                                                                                | Proof                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Panel (3.1.5)             | Ask/Plan/Agent tabs, chips (max 6 refs), fixed read-only steps in every mode, browser-local history (`framelyt-assistant-v1:<ws>:<proj>`, cap 40), replies are run-state text                        | `use-ide-assistant.ts`, `assistant-panel.tsx` |
| Agent runtime (2.6/2.7)   | Caller sends steps; max 10 steps, 10 s/step, events persisted, cancel between steps; modes enforced in `ToolsService`                                                                                | `agent.service.ts`, `tools.service.ts`        |
| Tools (8)                 | `workspace.read`, `project.read`, `product_entity.search`, `product_entity.read`, `artifact.read`, `knowledge.search` (reads); `artifact.create_draft`, `artifact.update_draft` (DRAFT only, staged) | `tools.service.ts` lines 27–37                |
| Context engine (2.5)      | Priority assembly, injection scan, masking, token budget (default 4000), uncertainty low/medium/high, source list, audit row. Never calls a model                                                    | `context.service.ts`                          |
| AI gateway                | `/ai/models`, `/ai/generate` only. No chat endpoint, no tool orchestration                                                                                                                           | `ai.service.ts`                               |
| `callTools` real adapter  | **Ignores tools, calls `generate`, returns `toolCalls: []`** (line ~304)                                                                                                                             | `packages/ai-core/src/index.ts`               |
| `callTools` test provider | Returns first tool name with empty arguments (fake)                                                                                                                                                  | same file, line ~145                          |
| Anthropic / Google        | Stubs, fail cleanly `AI_PROVIDER_NOT_CONFIGURED`                                                                                                                                                     | same file                                     |
| Chat tables               | **None.** No `ChatConversation` / `ChatMessage` model                                                                                                                                                | schema search, 0 matches                      |
| API keys on this machine  | None. Test provider is active. Real-provider path can only be mocked-fetch tested until user sets `OPENAI_API_KEY`                                                                                   | env check (Stage 1–3.1)                       |

## 2. Target architecture (smallest honest build)

### Server — one chat service, three modes

New surface in `apps/api/src/chat/` (controller + service), all behind existing AuthGuard + project membership (outsider 404, viewer 403 on send):

- `POST /projects/:id/chat` — body: `mode` (ASK | PLAN | AGENT), `prompt`, optional `conversationId`, optional reference ids, optional `approvedPlanId` (AGENT only).
  - **ASK:** build context (2.5) → model `generate` → store user + assistant messages → return text + sources + uncertainty + model label. Read-only, executes no tools.
  - **PLAN:** build context → model proposes steps as strict JSON (`generateStructured`) → server validates every step against the tool registry + mode rules → plan stored on the message → return plan. **Nothing executes.**
  - **AGENT:** requires a stored plan the user approved → runs exactly those steps through existing `AgentService` → returns run id; panel follows run events (existing SSE) and approval link (existing 3.1.10 path).
- `GET /projects/:id/conversations` + `GET /conversations/:id` — list and load history (member+). Replaces browser storage.
- `POST /conversations/:id/plans/:planId/approve` — records user approval of a PLAN (audit row). AGENT refuses without it.

### Data — two new tables (Prisma migration, SQLite)

- `ChatConversation`: id, projectId, workspaceId, createdBy, title (from first prompt, capped), createdAt, updatedAt.
- `ChatMessage`: id, conversationId, role (USER | ASSISTANT), mode, content, runId (nullable), sourcesJson (context sources used), planJson (nullable), planStatus (nullable: PROPOSED | APPROVED | DISCARDED), createdAt.
- Approvals, runs, events unchanged. Agent runs link by `runId`.

### Model path

- Test provider extended deterministically: same input → same valid structured plan (extend `generateStructured`/`callTools` test paths). Never fake success for real providers.
- Real provider: OpenAI-compatible `callTools` must send real tool definitions (name, description, JSON-schema parameters from the tool registry) and parse `tool_calls`. Unit-tested with mocked fetch. Live claim only with a user key.
- Every model call logs usage only (existing pattern in `ai.service.ts`). No prompt text in logs.

### Frontend — same panel, upgraded

- Ask: real model text, source chips (title + version) under each answer, missing-evidence line, click source → open tab (existing path).
- Plan: readable step list (plain words + target title), Approve / Discard actions. Discard executes nothing, ever.
- Agent: run state from existing SSE/poll paths, approval link "Review in Overview".
- Conversation list + new-chat button; model label from `/ai/models` (honest: "Test model (fake)" until a key is set).
- Old browser history key retired with a visible note in 3.2.2. Old local chats do not migrate silently.

## 3. The 16 subphases (user order, with dependencies made explicit)

| Sub                                   | Deliverable                                                                                                                                                                 | Build / reuse                                                  | Gate (proof)                                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 3.2.1 AI Chat Architecture            | Chat service skeleton: tables + migration, `POST /projects/:id/chat` ASK path only (context → generate → text + sources + uncertainty), shared DTOs/Zod, audit row per send | New `chat/` module; reuse `ContextService`, `AiGatewayService` | API test: member ASK returns text + sources; outsider 404; viewer 403; empty project uncertainty=high                 |
| 3.2.2 Conversation Management         | List/load conversations, create titled from first prompt, panel loads server history, new-chat switch                                                                       | New GET endpoints; panel replaces browser key                  | E2E: send, reload page, history still there; new chat starts empty                                                    |
| 3.2.3 AI Chat Interface               | Production panel: message list, composer states (sending/error/retry), model label, source chips opening tabs, missing-evidence line                                        | Existing panel + 3.1.11 focus/aria rules                       | E2E: Ask answer shows source chip; chip opens the tab; axe stays green                                                |
| 3.2.4 Ask Mode                        | Grounded answers: citations = context source list shown per answer, "not in your sources" when evidence missing, injection/masking from 2.5 stays                           | 2.5 context + `generate`                                       | API + E2E: question on StudyLoop requirement answered with its source; unknown claim path shows missing-evidence line |
| 3.2.5 Plan Mode                       | Structured plan from model, server validation (unknown tool / bad input / write tool in PLAN = rejected, plain error), plan stored, Approve/Discard in panel                | `generateStructured` + tool registry validation                | API test: valid plan stored, nothing executed (no run); write-tool plan rejected 400/403                              |
| 3.2.6 Agent Mode                      | Approved plan → existing runtime run → staged change → approval link; cancel/retry reuse 3.1.10                                                                             | `AgentService`, `ToolsService` unchanged                       | E2E: Plan approved → Agent stages spec change → approval applies in Overview; ACTIVE target blocked                   |
| 3.2.7 Context and References          | References deepened: active tab auto-include, selection attach, entity refs, context preview (what the model sees) before send                                              | 2.5 `buildContext` inputs from panel                           | E2E/API: answer changes correctly with/without reference; ref from other project dropped                              |
| 3.2.8 AI Tool Integration             | Tool definitions generated from registry (JSON schema per tool); model-facing read tools complete; write tools Agent-only                                                   | `tools.service.ts` registry is source of truth                 | Unit: definitions match registry; unknown tool name from model = rejected plan                                        |
| 3.2.9 Streaming and Live Execution    | Token stream into panel when provider supports it; run progress via existing events; buffered fallback stated, no fake per-token theater                                    | Provider `stream` (today buffered one chunk), existing run SSE | E2E: answer appears; run state updates live in panel; test provider path honest                                       |
| 3.2.10 Agent Workspace Operations     | Agent creates draft artifacts + stages draft edits via approved plans only; results list what was staged                                                                    | Existing create/update_draft tools                             | E2E: approved Agent plan creates DRAFT artifact; edit stages proposal, artifact unchanged until apply                 |
| 3.2.11 Human Approval and Diff Review | Panel shows staged diff summary + Review link; approve/apply stay human in Overview (2.11)                                                                                  | Existing approvals UI                                          | E2E: panel link lands on the pending approval; diff matches applied result                                            |
| 3.2.12 Conversation Memory            | Prior messages feed context (capped by 2.5 budget); follow-up questions resolve against history                                                                             | History → `buildContext`                                       | API test: follow-up "who asked for that?" answers from thread; long thread still respects budget                      |
| 3.2.13 Model Management               | `/ai/models` drives label + honest capability display; selection only among configured providers; no paid call without key                                                  | Existing gateway list; config-only switch                      | UI shows test model when no key; unknown model id = 400                                                               |
| 3.2.14 Reliability and Security       | Rate/timeout/token-budget on chat sends, audit per send/approve/run, provider errors mapped to plain messages, no secrets in logs                                           | Existing observability + config                                | API tests: oversize prompt 413/400, provider down = plain error, outsider 404 everywhere                              |
| 3.2.15 Advanced Chat UX               | Keyboard approve flow, quick prompts grounded in active tab, clear busy/empty/error copy, reduced-motion respected                                                          | 3.1.11 patterns                                                | Keyboard-only path Ask→Plan→Approve→Agent passes; axe zero critical/serious                                           |
| 3.2.16 End-to-End Validation          | Full StudyLoop journey through real panel + outsider step + perf spot-check + handoff docs                                                                                  | 3.1.12 pattern                                                 | §5 done criteria, all gates green                                                                                     |

**Dependency note (honest):** numbers are milestones, not strict build order inside each step. 3.2.8 (tool definitions) is needed inside 3.2.5/3.2.6, so each subphase lands the slice of its dependencies it needs; the named subphase then completes and proves the whole capability. 3.2.4 uses basic 2.5 context; 3.2.7 deepens references. No subphase is marked done on a partial slice.

**Example mapping (user's CRM example):** Ask explains from internal sources and names gaps. Plan (internal sources only, until a web tool exists) proposes steps. Agent runs an approved plan and produces draft artifacts for approval. The words "research the market" never imply live web access in 3.2; UI copy says "from your workspace sources."

## 4. Safety rules (all server-side, never browser-only)

- AuthGuard + membership on every chat route. Foreign project → 404. Viewer send → 403.
- Mode rules in `ToolsService` stay the single enforcement point: ASK/PLAN write tools rejected; PLAN executes nothing; AGENT executes only a stored, user-approved plan (max 10 steps, existing runtime cap).
- Plan validation before storage: tool name in registry, input shape valid, write tool in PLAN rejected, target in same project.
- 2.5 protections apply to every model input: untrusted fences, injection scan, email/number masking, token budget.
- AI never approves, publishes, or reaches outside. `APPROVE_CHANGE` / `PUBLISH` / `EXTERNAL_ACCESS` remain forbidden permissions.
- Audit: `context.built` (existing) + chat send + plan approve + run create.

## 5. Definition of done for 3.2

1. Ask through the real panel returns model text grounded in StudyLoop sources, sources shown and clickable, missing-evidence stated honestly.
2. Plan shows validated steps; Discard runs nothing; Approve is recorded server-side.
3. Agent runs only the approved plan; a staged change appears; human approval applies it; ACTIVE artifacts stay blocked.
4. Server history survives reload and browser change of machine profile (same account); browser key retired.
5. Outsider isolation and viewer 403 hold on every new route. Injection/masking still pass.
6. Real-provider `callTools` coded + mocked-fetch tested. Live claim only if user provides a key — otherwise recorded as not live-tested, never claimed.
7. Gates green per subphase and at 3.2.16: build, typecheck, lint, package tests, E2E, secret scan. Axe zero critical/serious on the panel.
8. Tracker, registry (Feature 2), and architecture doc updated with proof, not promises.

## 6. Explicit non-goals for 3.2

Document Studio, Canvas, Roadmap editor, Research automation (incl. live web research), specialized Requirement editor, Presentation editor, multi-agent orchestration, real-time collaboration. No semantic search claim (keyword stays). No guaranteed token streaming (buffered fallback allowed, stated).

## 7. Next step

User sends **3.2.1**. Then: write its plan file, build, integrate, test, update tracker — same rhythm as 3.1. No coding before that.
