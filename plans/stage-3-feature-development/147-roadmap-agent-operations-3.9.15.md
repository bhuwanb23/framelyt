# Stage 3.9.15 — Roadmap Agent Operations (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.9.md` (subphase 3.9.15). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §19's ten tools all map onto services that already exist (3.9.1–3.9.14), so the agent layer is a registry + per-tool input validation executed as the caller — no new mutation paths. The blueprint acceptance gate ("generate and modify draft roadmaps without silently changing approved plans") is enforced structurally: `roadmap.propose_update` computes a field-level diff and writes nothing, and AI plan drafting returns `executed: false` calls that a human/agent must run explicitly.

## 2. Design

- **Contracts** (`packages/shared/src/roadmaps/agent.ts`): `roadmapAgentToolSchema` (10 tools), a strict input schema per tool, run `{tool, input}` / `{tool, result}`, plan `{prompt}` → `{roadmapId, calls[{tool, input, rationale?}], executed: false}`.
- **Registry** (`RoadmapsAgentService.run`): dispatches as the caller userId — read (roadmap + optional items), create_draft (new roadmap in the same project), add_item (dates normalized to timestamps), propose_update (loads each item, diffs provided fields incl. date-part comparison, returns `{from,to}` changes + `applied:false`; wrong-roadmap item → 404; no writes, no audit), analyze_dependencies, calculate_schedule (today default start), simulate, compare_scenarios (`finishShiftWorkingDays` via the schedule engine's `workingDaysBetweenIso`), analyze_risks (full 3.9.14 detect), request_review (audit `roadmap.review.requested` + REQUESTED receipt; real approval workflow in 3.9.18). Per-tool input re-validated server-side → 400 with field detail.
- **Plan drafting** (`RoadmapsAgentAiService.plan`): structured pattern copied from 3.9.13 (exact shape block listing the 10 tools + propose-first rule, marker `AGENT_PLAN_JSON_REQUEST` last in the user prompt, 3 bounded repairs). Fake-provider branch in ai-core returns deterministic read+analyze calls. MiMo probe verified the real model sequences read → analyze_dependencies → calculate_schedule → propose_update.
- **Panel** (`roadmaps-agent-panel.tsx`): tool select + JSON input + run with pretty result; prompt → drafted calls each with its own Run button (every run still passes the server gate).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                               | Result       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| MiMo probe `req39-wavei-probe.mjs` (real-model plan: 4 valid calls, executed:false; read/add_item/simulate shift 2/schedule/request_review pass; propose diff exact + canonical untouched; invalid input 400)                      | pass (19/19) |
| E2E `roadmap-agent.spec.ts` (read/add persist; propose diff + canonical version unchanged; viewer read/propose 201 but add_item 403; outsider 404; compare_scenarios shift +2; fake plan ≥1 call + zero writes; panel run + draft) | pass         |
| Typecheck 21/21; shared/ai-core/API/web builds                                                                                                                                                                                     | pass         |

## 4. Honest deferrals

Planned-call inputs are not pre-validated against per-tool schemas at draft time (run validates → 400; the MiMo probe showed the model inventing `roadmap_id` keys, harmless because execution is explicit); request_review is an audit + receipt only (approval decisions land in 3.9.18); no multi-step autonomous execution loop (one tool per run call by design); add_item exposes a field subset (no readinessCriteria/dateApproved — PATCH remains the full-surface path); create_draft always clones the source roadmap's project (no cross-project draft targeting).
