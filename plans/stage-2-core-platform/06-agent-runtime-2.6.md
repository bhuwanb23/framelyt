# Subphase 2.6: Agent Runtime and Tool Execution

User text received Dec 14, 2026. Goal: execution foundation for Ask, Plan, and Agent modes.

## Scope as sent

- States: CREATED, QUEUED, RUNNING, WAITING_FOR_APPROVAL, COMPLETED, FAILED, CANCELLED.
- Modes: Ask reads and answers with citations. Plan proposes steps, no mutation. Agent executes tools, creates drafts, records activity, asks approval for protected actions.
- Tools: workspace.read, project.read, product_entity.search, product_entity.read, artifact.read, artifact.create_draft, artifact.update_draft, knowledge.search.
- Engine: dispatch, input/output validation, timeouts, retry bounds, cancellation, execution limits, step history.
- Runs store: id, request, mode, model, state, tool calls, results, errors, usage.
- API: POST /projects/:id/agent-runs, GET /agent-runs/:id, GET /agent-runs/:id/events, POST /agent-runs/:id/cancel.
- Tests: Ask cannot write. Plan cannot mutate. Agent creates drafts. Invalid tools rejected. Cancel stops work. Failed runs keep history.

## Build decisions (this repo)

- No real tool-calling model exists here (1.9 test adapter has no tool calls). So the caller sends explicit `steps` in the create request. The runtime validates and executes them in order. This proves dispatch, limits, history, and safety without a fake model.
- `agent_runs` and `agent_events` tables (SQLite). A run row holds request, mode, model label, state, result JSON, error, usage JSON. An event row holds seq, type, tool name, status, input/output JSON, error, timestamps.
- Modes: ASK and PLAN allow read tools only. A write tool returns 403 and the run ends FAILED with history kept. AGENT allows reads and draft writes only. No other writes exist in 2.6.
- Draft writes go through the 2.3 services. `artifact.create_draft` forces status DRAFT. `artifact.update_draft` appends a revision of a DRAFT artifact only. ACTIVE artifacts are never touched by the runtime.
- Limits: max 10 steps per run, 10 s per step, no automatic retry on tool errors (one failure ends the run as FAILED with the error recorded). Cancel sets a flag the loop checks before each step. A cancelled run ends CANCELLED and later steps never run.
- WAITING_FOR_APPROVAL exists in the state list but no step in 2.6 enters it. Protected actions beyond drafts need a later subphase. The state is reserved, not faked.
- Output validation: each tool output is checked against its shared schema before the run records it. Bad output fails the run.
- Access: project access (2.1). Create needs member+ in AGENT mode (it writes drafts). ASK/PLAN need member role too, for one simple rule. Viewer gets 403 on create. Reads of a run need project membership. Outsider 404.
- Runs execute synchronously inside the request. The state passes CREATED to QUEUED to RUNNING to a terminal state within one call. Events list in seq order.
- Audit rows: run.created, run.completed/failed/cancelled with counts. No step content in audit metadata.

## Acceptance gate

An authorized agent can read project context, create a draft artifact, and record every tool action.
