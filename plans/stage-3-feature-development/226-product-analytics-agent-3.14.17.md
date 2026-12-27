# 226 — Product Analytics AI Agent (3.14.17)

Status: Completed (completion slice 3.14.13–24, Wave 5 of 13)
Tracker: row `3.14.17` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `agent-panel.tsx` and `analytics.service.ts` (after fixing two compile errors Serena surfaced: nullable metric key, quality-report field names).
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (70)`; logs `brag-output\work\req3142-w5-*`.

## §1 Verdict

AI-generated numerical statements match actual query results and tool execution respects permissions: tools run server-side through the same permission-checked service methods as HTTP routes, answers are composed from tool evidence, and any LLM phrasing must pass numeric grounding (every claimed number within display tolerance of evidence, ISO dates excluded) and causal-claim rejection — otherwise the verified evidence summary is shown. The agent identifies correlations and hypotheses and never claims a release caused a movement.

## §2 Design

- Shared: `analyticsToolNameSchema` (the 11 blueprint tools), execute/ask input contracts, evidence + answer DTOs, pure helpers `extractAnswerNumbers`/`answerNumbersGrounded`/`containsCausalClaim` (unit-tested).
- API (`analytics.service.ts`, `AiGatewayService` injected optionally; `AiModule` imported): `executeAnalyticsTool` dispatching all 11 tools to existing methods (list/get/query/compare/funnel/retention/segments/evaluate/quality/chart/report-draft); `askAnalyticsAgent` with deterministic intent routing (retention/adoption/funnel-steps/segments/experiment/default investigation + chart), always attaching data-quality evidence, templated answer under the test provider, verified-LLM path otherwise.
- Routes: `POST /projects/:id/analytics/agent/tools/execute`, `POST .../agent/ask` (viewer; unauthenticated denied).
- UI: `agent-panel.tsx` — question input against the selected metric, answer + per-tool evidence + limitations.

## §3 Gates

| Gate                          | Result                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Shared build + units          | pass; analytics tests 70/70 (number extraction/date stripping, grounding tolerance, causal detector, tool enum)                   |
| 30                            |                                                                                                                                   | Typecheck | 21/21 fresh |
| Builds api+web                | pass                                                                                                                              |
| E2E `analytics-agent.spec.ts` | 1 passed (tool exec, 400 bad metric, anon denied, grounded template answer with query+quality evidence, retention routing, panel) |
| Serena diagnostics            | `{}`                                                                                                                              |

## §4 Deferrals

- Multi-turn conversation memory and free-form LLM tool selection: the deterministic router covers the blueprint intents; LLM phrasing is an enhancement layer over verified evidence, never the source of numbers.
- `create_report_draft` returns an unpersisted draft payload; persisted cross-studio artifacts land in 3.14.21.
