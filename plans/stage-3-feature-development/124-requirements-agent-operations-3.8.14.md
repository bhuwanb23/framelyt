# Stage 3.8.14 — AI Agent Requirements Operations (Implementation Plan)

Status: Implemented against §18 of `docs/plans/stage_3.8.md` (subphase 3.8.14). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one factual adjustment: the existing Ask/Plan/Agent runtime has **no function-calling loop** (modes are prompt-level behaviors in chat; verified — no tool dispatch exists in any controller). Rather than inventing a parallel runtime, this subphase defines the tool _contracts_ in shared and implements the dispatch + safety policy server-side as one endpoint — precisely the surface a future chat tool-loop will call. The blueprint's safety rules are enforced in code, not prompted.

## 2. Design

- **Contracts:** `packages/shared/src/requirements/tools.ts` — the 11 blueprint tools (`requirement.search/read/create_draft/propose_update/generate_criteria/analyze_quality/detect_duplicates/detect_conflicts/get_dependencies/propose_relationship/request_review`), per-tool input schemas, and a discriminated-union result envelope `{tool, mode, applied, result}`.
- **Endpoint:** `POST /projects/:projectId/requirements/agent-tools` — envelope validated by zod; input re-validated per tool; result re-validated against the union before responding.
- **Mode policy (server-enforced):** ASK → read tools only (403 otherwise). PLAN → proposals/previews only: `analyze_quality`/`detect_*` run the same deterministic+AI composition as their persisted counterparts but write nothing; `propose_update`/`generate_criteria`/`propose_relationship`/`request_review` return proposals with `applied:false`. AGENT → additionally `create_draft` (DRAFT lifecycle, origin SUGGESTED), persisted analyses, and applying `propose_update`/`generate_criteria` **only when the target is DRAFT** — otherwise proposal-only. `propose_relationship` never applies in any mode (protected change). PLAN/AGENT require member role; ASK tools work for viewers.
- **Guards:** requirement ids are re-checked against the path project (cross-project id → 404); every call — applied, proposal, or rejected — writes a `requirement.agent_tool` audit event with tool/mode/applied/error metadata.
- **UI:** agent panel (tool + mode selects, contextual fields, result summary + JSON) so the policy is demonstrable end-to-end, not just via API.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                        | Result       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| MiMo probe `req-waved-probe.mjs` (ASK search ✓; ASK+PLAN create_draft 403 ✓; AGENT draft+update applied ✓; criteria applied n=10 ✓; PLAN quality preview findings=12, nothing applied ✓; request_review→SUBMITTED ✓; AGENT update on SUBMITTED proposal-only ✓; anon 401 ✓) | pass (19/19) |
| E2E `requirements-agent.spec.ts` (ASK search UI; ASK create alert; AGENT create REQ-002; PLAN proposal leaves title intact (API); AGENT criteria applied (API); AGENT update on SUBMITTED proposal-only; anon 401)                                                          | pass         |

## 4. Honest deferrals

No chat tool-loop wiring (the endpoint + contracts are the integration surface; a runtime can call them verbatim). `request_review` carries rationale only — reviewer assignment lands with the Wave E review flow. Agent-applied criteria/updates on non-DRAFT requirements stay proposals by design, per the "never modify approved state" gate.
