# Subphase 3.1.5 — AI Assistant Panel

Status: **Done.** Validated Dec 15, 2026.
Date: Dec 15, 2026. The panel uses the existing Stage 2 permission-checked
agent runtime and keeps the test-provider limitation visible.

## Delivered

- Persistent right-side assistant panel with Ask, Plan, and Agent modes.
- Conversation history and attached references persisted per workspace/project
  in versioned browser storage.
- Active artifact/entity is included in every run without a manual attach.
  Attach active, Attach selection, and removable reference chips add more.
  History is capped at 40 messages; references are capped at 6.
- Fixed, mode-aware caller steps using project, artifact, Product Brain, and
  keyword knowledge tools.
- Async agent-run endpoint and authenticated server-sent event stream for
  persisted state and tool-call progress.
- Run cancellation, retry, error state, and recent tool-event display.
- Existing runtime authorization remains authoritative: Ask and Plan cannot
  write, Agent writes remain staged, and approval is still required before a
  protected change is applied.

## Honest limits

- The current provider is `test-provider` / caller steps. No model chooses
  tools and no generated model-token stream is claimed.
- Agent mode does not invent a write payload. It runs authorized context and
  knowledge steps; protected writes continue through the existing staged-change
  and approval workflow.
- History is local browser history for this subphase. Server-side conversation
  storage is deferred.
- Async execution is in-process for this local phase. Durable queue recovery
  across API restarts remains a worker/infrastructure follow-up.
- Cancellation is cooperative: a currently executing database tool is allowed
  to finish, then the runtime honors the request before the next step and
  before the terminal state is finalized.

## API flow

```text
AssistantPanel
  -> POST /projects/:id/agent-runs/async
  -> GET /agent-runs/:id/stream (authenticated SSE)
  -> GET /agent-runs/:id (final result)
  -> POST /agent-runs/:id/cancel (when requested)
```

The stream only exposes events for a run the signed-in user can access. The
runtime still checks workspace membership, project scope, role, mode, tool
permission, and artifact scope on every tool call.
