# Subphase 3.2.2 — Conversation Management (Locked)

Status: Done Dec 15, 2026. User sent it Dec 15, 2026. Plan file 15 holds the 16-step roadmap.

## Done proof (Dec 15, 2026)

- Backend: `POST /conversations`, `GET /projects/:id/conversations` (limit, archived, q), `GET /conversations/:id`, `GET|POST /conversations/:id/messages`, `PATCH /conversations/:id`, `DELETE /conversations/:id`. Migration `20261215164932_stage322_conversations` adds `mode`, `archivedAt`, `parentId`, `blocksJson`, `toolCallsJson`, `metadataJson`. Audit actions `chat.conversation.created/renamed/archived/restored/deleted`.
- Frontend: same panel. New client `lib/api/chat.ts`. Ask sends save on the server. On open, the hook restores the remembered chat (browser key `framelyt-conversation-3-2-2:<ws>:<proj>` holds the id only) or the latest chat. The panel has New chat, search, Archived checkbox, and Open / Rename / Archive-or-Restore / Delete. Plan and Agent runs still use the Stage 2 run path and are not saved as chat turns yet (3.2.5/3.2.6). The panel says this.
- API test "Subphase 3.2.2: conversation CRUD, search, archive, resume, isolation" passes. It covers create, send, list, search, rename, archive, restore, delete, viewer read-only, outsider 404, anon 401.
- E2E `assistant.spec.ts` passes: send Ask, reload page, same text shows from server, New chat clears the message view, Open chat restores it.
- Gates Dec 15, 2026: format pass, build 15/15, typecheck 21/21, lint 15/15 (9 pre-existing web warnings), package tests 30/30 (API 26), E2E 16 passed, secret scan 332 files. Full E2E failed twice first on known signup-timeout flakes. Each failed test passed alone. The final full run passed 16/16.
- Known limits: Plan/Agent panel turns are not server chat turns yet. No branch endpoint or UI. Search is keyword only.

## Objective

Persistent, project-aware conversations on the server. The panel loads server history, so a user can refresh the page and continue the same chat without losing messages.

## Current state (checked in code)

- 3.2.1 built the tables and `POST /projects/:id/chat` (ASK). Stored history wins on continue.
- No list/load/rename/delete endpoints exist yet.
- The panel (`use-ide-assistant.ts`) keeps message text in browser storage (`framelyt-assistant-v1:<ws>:<proj>`, cap 40) and sends fixed agent steps in every mode. Refresh keeps text only because the browser kept it.
- Plan/Agent run messages are run-state text from the Stage 2 runtime. They are not chat messages yet (Plan arrives 3.2.5, Agent 3.2.6).

## Design choices (smallest honest build)

### Database (new migration, SQLite text conventions)

`ChatConversation` gains:

- `mode` String default `ASK` — the last mode used in this conversation. The user text says "track conversation mode". One conversation can hold Ask, Plan, and Agent turns later, so this field means "last mode", not "only mode".
- `archivedAt` DateTime? — archive is reversible. Archived conversations leave the default list.
- `parentId` String? + self-relation `ChatBranch` — branching is supported later (user text: "later"). No branch endpoint in 3.2.2. No fake button.

`ChatMessage` gains (user text: structured blocks, tool-call refs, execution metadata):

- `blocksJson` String default `[]` — content blocks, e.g. `[{type:"text",text:"..."}]`.
- `toolCallsJson` String default `[]` — tool-call references (`runId` already links the run).
- `metadataJson` String? — provider, model, uncertainty for the assistant turn.

Roles: the user interface shows `user | assistant | tool`. Stored chat roles stay `user | assistant` until tool turns exist (3.2.8). The DTO role enum gains `tool` so the shape is ready; no fake tool rows are written.

Modes stay uppercase `ASK | PLAN | AGENT` (existing `agentModeSchema`, used by every Stage 2 endpoint). The interface in the user text uses lowercase; the API keeps the existing codes.

### API (all behind AuthGuard + project membership)

New routes in the existing `chat/` module. Outsider 404, viewer read-only, member write:

- `POST /conversations` — body `{projectId, title?}`. Creates an empty conversation. 201.
- `GET /projects/:id/conversations?limit=&archived=&q=` — newest-updated first, cap 50. `q` searches title and message text (keyword, SQLite LIKE). Archived excluded unless `archived=true`.
- `GET /conversations/:id` — `{conversation, messages}` (latest 200, chronological). This is the resume path.
- `PATCH /conversations/:id` — `{title?, archived?}`. Rename / archive / restore. Member+.
- `DELETE /conversations/:id` — hard delete (messages cascade). Member+. Archive stays the reversible path.
- `GET /conversations/:id/messages?limit=` — messages only, chronological, cap 200.
- `POST /conversations/:id/messages` — listed in the user text. Implemented as a send alias: same ASK handler as `POST /projects/:id/chat` with the conversation forced. One handler, no second path. Body is `sendChatRequestSchema` minus `conversationId`. Archived conversation -> plain 400.

`sendChatRequestSchema` also gains optional `title` so `POST /projects/:id/chat` can set an explicit title when it creates the conversation. Default stays first-80-chars of the prompt.

Conversation DTO gains `mode`, `archivedAt`, `parentId`, `messageCount`. Message DTO gains `blocks`, `toolCalls`, `metadata`.

Audit: `chat.conversation.created`, `chat.conversation.renamed`, `chat.conversation.archived`, `chat.conversation.deleted` (id + project only, no text).

### Frontend (same panel, no new tree)

- New client `apps/web/src/lib/api/chat.ts`: create, list, load, rename/archive, delete, send.
- `useIdeAssistant` switches Ask sends to `POST /projects/:id/chat` (server). On project open it lists conversations, restores the last open one (browser key `framelyt-active-conversation-3-2-2:<ws>:<proj>` holds the id only, never message text), else loads the most recently updated conversation, else starts empty. New chat clears the view; the server conversation is created on first send (or via `POST /conversations`).
- Panel gains a conversation area (still 3.1.11 focus/aria rules): New chat button, conversation list with search input, open / rename (inline input) / archive-or-restore / delete (two-step confirm) per conversation. 3.2.3 polishes this surface.
- Plan/Agent tabs keep the existing Stage 2 run path in 3.2.2 (read-only steps, live events). Those run messages remain browser-session only until 3.2.5/3.2.6 store them as server turns. This limit is stated in the panel copy and here, not hidden.
- Old browser key `framelyt-assistant-v1:<ws>:<proj>`: its messages are NOT migrated silently. On first load after this change the panel shows one plain note ("Older browser chats were not moved. New chats are saved on the server.") and removes the old key.

## Acceptance gate

1. API test: create -> send via `/conversations/:id/messages` -> list shows it -> `GET /conversations/:id` returns both turns -> rename -> archive (leaves default list) -> restore -> search `q` finds it -> delete -> 404. Outsider 404 everywhere; viewer can read list/detail but rename/send/delete give 403.
2. E2E: send an Ask message in the real panel, reload the page, the same user + assistant text is visible from the server. New chat starts empty. Opening the older conversation from the list restores its history.
3. Full gates: format, build, typecheck, lint, package tests, E2E, secret scan.

## Boundaries

No Plan/Agent server behavior (3.2.5/3.2.6). No branching UI. No panel polish (3.2.3). Semantic search still 400 by design. No new tables beyond the column migration.

## Next step

User sends 3.2.3 (production chat interface).
