# 187 — Stage 3.15 Wave F: AI Collaboration (3.15.17–3.15.18)

Migration: `20261225210000_collaboration_agent_takeover`
(`agent_runs.takenOverById/takenOverAt`). Builds green; API it green;
E2E `collab-assistant.spec.ts` green.

## 3.15.17 AI Collaboration Assistant (deterministic)

`AssistantService` composes summaries from stored, authorized records
only — there is no generation step, so fabricated approvals/facts are
structurally impossible. Kinds: `discussion` (thread/resolve counts +
unresolved list), `unresolved` (open threads, question heuristic =
body contains "?"), `review-agenda` (pending reviews with reviewer
states + due dates), `pending-approvals` (reviews + staged-change
approvals, always labelled PENDING), `changes` (audit counts since a
date), `suggested-reviewers` (ranked by recorded review participation),
`handoff` (composite of pending approvals + agenda + unresolved).

Endpoint: `POST /workspaces/:id/assistant/summarize`. UI:
`AssistantPanel` preset buttons + section rendering in the
collaboration panel.

## 3.15.18 Shared AI Agent Workflows

Built on the canonical `AgentRun`/`AgentEvent` models (no parallel
run store):

- `GET /workspaces/:id/agent-runs` — workspace-scoped shared list with
  dual attribution (provider/modelName + authorizing human `createdBy`
  with resolved name).
- `GET .../agent-runs/:runId` — detail + execution timeline.
- `POST .../takeover` — member+ human takeover: stamps
  `takenOverById/At`, sets `cancelRequested`, appends a `TAKEOVER`
  timeline event, audits `agent.taken_over`. Terminal runs refuse.
- `POST .../cancel` — sets `cancelRequested` (agent loop honors it),
  audits `agent.cancel_requested`.
- `POST .../prepare-approval` — the calling member creates a review
  request prepared by the run (`preparedByAgentRunId`); approval still
  requires assigned human reviewers under 3.15.13–14 rules. Audited as
  `agent.review_prepared`.

UI: `AssistantPanel` agent-runs section (list, takeover/cancel).

## Known limitations

- Assistant "questions" use the deterministic "?" heuristic (documented
  in DTOs); semantic detection would need an LLM pass (deferred).
- Takeover stops the agent at its next cancellation checkpoint (existing
  `cancelRequested` semantics); it does not resume the run manually.
- Checkpoint responses (WAITING_FOR_APPROVAL continue/cancel) remain
  owned by the agent module's approval flow; collaboration surfaces
  them read-only.
