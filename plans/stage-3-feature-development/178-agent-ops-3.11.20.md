# 178 — Wave H: AI Agent Decision Operations (3.11.20)

Status: COMPLETE 2026-12-24. Blueprint §24 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.20 (Wave H).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `get_symbols_overview`
  on `roadmaps-agent.service.ts`, `execution-agent.service.ts`,
  `tools.service.ts`, `decisions.service.ts` before extending;
  `get_diagnostics_for_file` on the new service → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): agent-transcript
  class remains 0-saved per Wave 0/E smokes; NO-GO stands.

## §1 Verdict

Agents can analyze decisions and propose changes without bypassing
governance (blueprint acceptance gate). The 14 blueprint tools
delegate to canonical services under ASK/PLAN/AGENT mode gates;
there is no approve tool and no apply tool at any mode.

## §2 Design

- **Shared** (`packages/shared/src/decisions/agent.ts`):
  `DECISIONS_AGENT_TOOL_VALUES` (14), pure
  `canDecisionsAgentToolRun(mode, tool)` — ASK/PLAN = read-only +
  compute set, AGENT = all; persisting set requires AGENT.
  Invoke request/result + call DTO schemas.
- **Persistence**: migration `20261224140000_stage31120_decisions_agent_calls`
  (`decisions_agent_calls` invocation log incl. REJECTED calls).
- **Service** (`decisions-agent.service.ts`): mirrors the execution
  agent precedent (mode gate, record + audit every call, member
  required beyond ASK). Dispatch delegates:
  search/read/create_draft/get_history/get_evidence/
  compare_alternatives/challenge/propose_change (decisions,
  evidence, tradeoff, challenge, changes services);
  create_request/analyze_impact/simulate/generate_operations/
  submit_review/get_status (changes, impact, simulation, proposal
  services + latest application lookup). `submit_review` targets
  SUBMITTED only — approval stays human.
- **Routes**: `POST /projects/:id/decisions-agent/invoke`,
  `GET /projects/:id/decisions-agent/calls` (own controller).
- **Web**: `decisions-agent-panel.tsx` (tool/mode selectors + inputs)
  - client fns.

## §3 Tests / gates

| Gate                                                                                                  | Result                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (14 tools exact, no approve/apply substring, ASK/PLAN deny persisting, AGENT allows all) | 101/101 pass (+4)                                                                                                                                                                                                                                               |
| API build, web build                                                                                  | pass (fixed `reason` string type)                                                                                                                                                                                                                               |
| Typecheck (turbo)                                                                                     | 21/21                                                                                                                                                                                                                                                           |
| E2E `decision-agent.spec.ts`                                                                          | pass — ASK search delegates, ASK/PLAN create_draft 403 + REJECTED logged, viewer ASK ok / AGENT 403, AGENT draft persists DRAFT, propose→analyze→submit→get_status chain ends SUBMITTED (never approved by agent), calls log assertions, outsider 404, UI panel |
| Serena diagnostics (new service)                                                                      | clean                                                                                                                                                                                                                                                           |

## §4 Deferrals

- Runtime-level tool registration in the generic Agent Runtime
  (`tools.service.ts` TOOL_DEFINITIONS) — the decisions agent runs
  through its own invoke endpoint like the execution agent; unifying
  registries is a platform refactor outside this wave.
- Multi-step agent orchestration (LLM-planned tool chains) — tools
  are invoked individually; the blueprint example flow is covered by
  composing the same delegations in Wave L's golden E2E manually.
- Agent identity/impersonation hardening → Wave K1 security audit.
