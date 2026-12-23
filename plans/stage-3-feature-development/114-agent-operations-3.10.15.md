# 114 — AI Execution Agent Operations (3.10.15)

## Tools & modes

Eleven tools (`task.search` … `task.request_review`) invoked via `POST /projects/:id/tasks/agent/invoke {tool, mode, input}` under three modes enforced by the pure `canAgentToolRun` matrix:

- **ASK** — read-only tools only (search/read/analyze/suggest/summary); anything else → 403.
- **PLAN** — everything except `task.create_draft`; proposals return data but persist nothing except the invocation log.
- **AGENT** — drafts persist (`create_draft` → real BACKLOG task); `task.propose_update` applies only with `approved: true` and never to protected targets (status changes, or any change to a task in an ACTIVE sprint).

Viewer role may ASK; PLAN/AGENT require member. Every invocation — including mode rejections — writes an `ExecutionAgentCall` row (mode, tool, input, output, proposal, status) and a `agent.tool_called`/`agent.tool_rejected` audit event.

## Tool implementations

Reuse over reinvention: search/read over project tasks, dependency/blocker analysis over `getDependencyGraph`, assignment via `getAssignmentSuggestions`, subtasks via deterministic decomposition preview, summary via `AiGatewayService.generateStructured` with a fake-provider marker (`EXECUTION_AGENT_SUMMARY_JSON_REQUEST`, counts-in/pure-out). `task.prepare_sprint` is a pure selection (`selectSprintCandidates`): READY tasks by priority→rank, advisory-blocked skipped and reported, greedy capacity fill; returns a `SprintProposal` — creating the sprint stays an explicit human action (UI button / existing sprint endpoints), satisfying "prepare a valid proposal without modifying approved commitments".

## UI

Agent panel in Execution Studio: mode/tool/task/input/capacity/approve controls, Run, result summary with proposal candidates + risks, invocation history.

## Gates proven

Unit: mode matrix, sprint-candidate selection (priority order, blocked skip, capacity greedy, unestimated last). API `Subphase 3.10.15`: ASK search ok + write 403, viewer PLAN 403, PLAN prepare_sprint proposes without persisting any sprint (capacity + blocked-skip asserted), AGENT draft persists, unapproved update applies nothing, approved update applies, protected status patch never applies, summary deterministic, all calls recorded.
