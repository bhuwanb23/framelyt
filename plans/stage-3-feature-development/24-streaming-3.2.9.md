# Subphase 3.2.9 — Streaming and Live Execution: SSE With Replay, Cancellation, and Idempotency

Status: **Done (Dec 16, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.9.
Depends on 3.2.8. Transport: Server-Sent Events for one-way streaming, standard HTTP for actions. No WebSockets.

## Design

1. **Start is a normal POST.** `POST /projects/:id/chat/stream` resolves the conversation, builds context, persists the user turn plus a placeholder assistant row (`metadata.streaming`), emits `message.started`, and returns the pair immediately. Generation runs in the background (`runGeneration`) and every step is persisted.
2. **Events are durable.** New `ChatStreamEvent` table (streamKey = assistant message id, monotonic `seq` per stream, unique `[streamKey, seq]`). Types: `message.started|delta|completed|failed`, `tool.started|completed|failed`, `agent.status`, `approval.required`, `run.completed|run.failed` (shared `chatStreamEventSchema`).
3. **Follow/replay is one GET.** `GET /projects/:id/chat/messages/:messageId/stream?after=<seq>` (Nest `@Sse`) replays persisted events after the sequence and follows until terminal. Agent-run events for an executed plan are bridged into the same envelope (`TOOL_CALL`→`tool.started`, `TOOL_RESULT`→completed/failed, `STATE`→`agent.status`, terminal run state→`run.completed|failed`, staged approval→`approval.required`). Messages finished by buffered sends synthesize one terminal event so replay always ends. A placeholder orphaned by a restart is finalized as failed after 10 minutes without activity.
4. **Cancellation.** `POST .../cancel` aborts the in-process generation controller (provider receives the signal; the loop also checks between chunks). Partial text is persisted (throttled during generation, always on cancel/failure) and marked `failed + cancelled` honestly. Cancelling a terminal message is a no-op `{cancelled:false}`.
5. **Idempotency.** `idempotencyKey` on sends (unique per conversation after the 3.2.9 scope fix; lookup is project-scoped). Retried starts/sends return the original turn pair — including the concurrent race loser (unique-violation catch). Reconnecting never duplicates messages or operations.
6. **Gateway streaming.** `AiGatewayService.streamGenerate` forwards chunks (and the abort signal). Test provider yields per word; the OpenAI-compatible adapter currently buffers to one chunk (real token streaming is a provider-side follow-up, honestly noted).

## Web behavior

- Ask/Plan sends now start-then-stream: optimistic user bubble, placeholder assistant bubble replaced by streamed deltas (`event.text` is the full buffer, so replay is idempotent), `agent.status` shows as the bubble's live status (e.g. planning).
- Stop calls the cancel endpoint, then aborts locally; the panel refetches the conversation so exactly the persisted partial text shows.
- Opening a conversation whose last assistant bubble is still `streaming` resumes from persisted events and refetches canonical messages on completion.

## Tests (Dec 16, 2026)

- API "Subphase 3.2.9" in `main.test.ts`: stream start placeholder, SSE `message.started → message.delta… → message.completed` with ascending seq, `?after=2` replay with no duplicates, idempotent restart returns the same pair (conversation still 2 messages, `streaming` cleared), buffered-send idempotency, cancel-on-terminal no-op, outsider stream 404 / anonymous 401, and the executed-plan bridge (`tool.started` + `run.completed` on the plan message stream).
- E2E `tests/e2e/streaming.spec.ts`: streamed answer with source chip + read-only line, reload restores the turn, server holds exactly 2 messages. Regression: ask-mode, plan-mode, chat-interface, agent-mode specs pass over the new streaming panel path.
- Full API suite 39 tests pass; api lint clean; web lint 0 errors (9 pre-existing warnings); api/web/shared/ai-core typecheck pass; build 15/15.

## Limits carried forward

- One in-process generation at a time per stream (concurrent limits land in 3.2.14); a server restart mid-generation is recovered as an honest failure with partial text, not resumed generation.
- Streaming metadata provider/model comes from the gateway's active provider info; per-request model selection completes in 3.2.13.
- Plan execution remains the synchronous 3.2.6 path; its live progress is replayed from persisted agent events (durable async execution is 3.2.14 territory).
