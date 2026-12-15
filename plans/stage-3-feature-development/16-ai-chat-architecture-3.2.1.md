# Subphase 3.2.1 — AI Chat Architecture (Locked)

Status: Done Dec 15, 2026. User sent it Dec 15, 2026.

Built: shared contracts in `packages/shared/src/ai-chat.ts` (mode reuses `agentModeSchema`, response validated with `sendChatResponseSchema` in the service before return). Tables `ChatConversation`/`ChatMessage` with migrations `20261215162618_stage321_chat` and `20261215162742_stage321_chat_uncertainty` (uncertainty is its own column, default high). Backend `apps/api/src/chat/` (controller POST `projects/:id/chat`, service ASK handler: access 404/member+, conversation resolve/create, stored history wins over client history, 2.5 context, gateway generate, one transaction for both turns + `chat.sent` audit). PLAN -> 400 "arrives in 3.2.5", AGENT -> 400 "arrives in 3.2.6". AiModule now exports the gateway. No frontend change this subphase (panel upgrade is 3.2.3; recorded deviation from the folder list in the user text).

Gates Dec 15, 2026: format pass, build 15/15, typecheck 21/21, lint 15/15 (9 pre-existing web warnings), package tests 30/30 (API 25 tests, new chat test passes), E2E 16 passed (first run after server restart failed 4 on signup timeouts; after a 45 s rest the same suite passed 16/16 — known local flake, not fixed), secret scan 326 files. Plan file 15 holds the 16-step roadmap.

## Objective

Design the unified architecture that connects the IDE chat panel to the Stage 2 AI infrastructure, and prove the first path end to end: a chat request reaches the correct mode handler and returns a validated response.

## Flow (target, built stepwise through 3.2)

```text
User
  |
  v
IDE Chat Panel (existing right dock, upgraded in 3.2.3+)
  |
  v
Conversation API  ->  POST /projects/:id/chat   (this subphase: ASK only)
  |
  v
AI Interaction Controller (ChatService)
  +-- Ask Mode    -> context -> model generate -> text + sources   (THIS SUBPHASE)
  +-- Plan Mode   -> structured plan, stored, nothing runs         (3.2.5)
  +-- Agent Mode  -> approved plan -> existing AgentService        (3.2.6)
  |
  v
AI Context Engine (existing 2.5: Product Brain + Knowledge + Active Artifact + History)
  |
  v
Model Gateway (existing AiGatewayService) / Agent Runtime (existing AgentService, reused as-is)
  |
  v
Response / Events / Proposed Changes (existing approval path)
```

## Implementation in this subphase

### Shared contracts (`packages/shared/src/ai-chat.ts`, new)

- `chatModeSchema` = `agentModeSchema` (ASK | PLAN | AGENT), reused, not duplicated.
- `chatMessageRoleSchema` = user | assistant.
- `sendChatRequestSchema` (body of POST): `mode` (this subphase accepts ASK only; PLAN/AGENT return a plain 400 "not built yet in this subphase" instead of silently pretending), `prompt` (trim, 1–8000), optional `conversationId`, optional `selectedEntityIds` (max 20, ids dropped by the context engine when foreign), optional `selectedArtifactId`, optional `history` (max 50, each role+content 1–8000; for the ASK path the server prefers stored conversation turns when a conversationId is given).
- `chatConversationDtoSchema`: id, projectId, workspaceId, title, createdAt, updatedAt.
- `chatMessageDtoSchema`: id, conversationId, role, mode, content, runId nullable, sources array (reuse `contextSourceSchema`), uncertainty (low|medium|high), plan nullable (null in 3.2.1), createdAt.
- `sendChatResponseSchema`: conversation, userMessage, assistantMessage, provider, model, usage. This is the validated response shape.
- Re-export from `packages/shared/src/index.ts`.

### Database (`packages/database/prisma/schema.prisma` + migration)

Two new models, SQLite text conventions as everywhere else:

- `ChatConversation`: id cuid, projectId FK cascade, workspaceId, createdBy FK to User (relation `ChatCreator`), title, createdAt, updatedAt. Index (projectId, updatedAt).
- `ChatMessage`: id cuid, conversationId FK cascade, role (user | assistant), mode (ASK | PLAN | AGENT), content, runId nullable (plain string, no FK — keeps it loose for agent runs), sourcesJson default "[]", planJson nullable, planStatus nullable (PROPOSED | APPROVED | DISCARDED), uncertainty default "high", createdAt. Index (conversationId, createdAt).
- Add relation fields on `Project` and `User`. Migration `20261215xxxxxx_stage321_chat` via `prisma migrate dev --name stage321_chat` style; apply to dev DB and test DB. Never edit applied migrations.

### Backend module (`apps/api/src/chat/`, new)

One module, folder names from the user text mapped to real files (no empty folders):

- `chat.module.ts` — imports AuthModule + AuthorizationModule (global) + ContextModule + AiModule; provides `ChatService`; controller `ChatController`.
- `chat.controller.ts` — `POST projects/:id/chat` with `ZodValidationPipe(sendChatRequestSchema)`, AuthGuard, Swagger summary. Mode routing lives in the service: `handleAsk` now; `handlePlan`/`handleAgent` stubs throw a plain BadRequest ("Plan mode arrives in subphase 3.2.5") so the route shape is final but no behavior is faked.
- `chat.service.ts` — ASK handler:
  1. `assertProjectAccess` (outsider 404). Then `assertRole(role, "member", ...)` for sends (viewer 403).
  2. Resolve conversation: given id → must belong to this project, else 404 (foreign conversation ids must not leak). Create new otherwise; title = first 80 chars of prompt.
  3. Load stored history (latest 40 turns, chronological) when a conversation exists; else use client-sent history.
  4. `ContextService.buildContext(userId, projectId, { prompt, selectedEntityIds, selectedArtifactId, history })` — reuse as-is. It writes the existing `context.built` audit row.
  5. `AiGatewayService.generate({ messages: [system, user] })` — reuse as-is. Test provider default; no key needed.
  6. Persist user message + assistant message (sourcesJson = context sources, uncertainty from diagnostics) in one transaction; touch conversation updatedAt.
  7. Write audit `chat.sent` (actor, project, mode, conversationId; no prompt text, no secrets).
  8. Validate the response with `sendChatResponseSchema` before returning (validated response = acceptance gate).
- Modes PLAN and AGENT: explicit plain rejection in 3.2.1. No new agent engine. Agent runtime reused untouched in 3.2.6.

### Frontend modules

The user text names `features/ai-chat/` folders. 3.1 built the panel under `components/ide/assistant/` + `features/ide/hooks/use-ide-assistant.ts`. This subphase creates **no** parallel frontend tree: 3.2.3 upgrades the existing panel in place (one panel, not two). The API client wrapper for chat lands with 3.2.3, where the panel switches to server history. This deviation is recorded here and in the tracker, not hidden.

## Error handling conventions (existing, restated)

Standard shape `{ error: { code, message, category }, requestId, path, timestamp }`. Foreign conversation or project → 404. Viewer send → 403. Bad body → 400 with field detail. Provider failure → plain 400 message from gateway (no fake answer, no stored assistant message).

## Acceptance gate

API tests (in `apps/api/src/main.test.ts` or a chat spec run by the same suite):

1. Member ASK on a project with a requirement → 201, response validates against `sendChatResponseSchema`, assistant text non-empty, sources include the requirement, conversation + 2 messages persisted (verified by second ASK continuing the same conversation: history count grows, same conversationId).
2. Outsider ASK → 404. Viewer ASK → 403. Anonymous → 401.
3. PLAN mode → 400 plain "arrives in 3.2.5" (no fake plan). AGENT mode → 400 plain.
4. Foreign conversationId (other project) → 404.
5. Empty-evidence project → uncertainty "high" reaches the response.

## Boundaries

No panel change. No Plan/Agent execution. No streaming. No model selection change. No new tool. Browser history untouched (retired in 3.2.2/3.2.3). Semantic search still 400 by design.

## Next step

User sends 3.2.2 (conversation management endpoints + panel switch to server history).
