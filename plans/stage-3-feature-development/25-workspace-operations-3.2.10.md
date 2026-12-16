# Subphase 3.2.10 — Agent Workspace Operations: Meaningful Product Work Through Domain Services

Status: **Done (Dec 16, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.10.
Depends on 3.2.9. Rule enforced throughout: agents operate through the same domain services as the app (`ProductBrainService`, `ArtifactsService`); no tool writes database tables directly.

## Entity lifecycle audit (decision recorded)

`ProductEntity.status` is `DRAFT | ACTIVE | ARCHIVED` with default `DRAFT`, and `ProductBrainService.createEntity` accepts a forced status. Agent-created entities therefore use **forced DRAFT** (input status ignored) — the draft/proposal representation needs no new table. `evidence.link` attaches only to DRAFT entities; approved entities change through proposals (`change.propose`), keeping the 3.2.11 approval rule intact.

## New tools (`apps/api/src/agent/tools.service.ts`)

All are AGENT-only writes (`WRITE_TOOLS`), registry-authorized, and return `{ ..., provenance: { runId, projectId, tool, actorId } }` (runId now threaded through `ToolContext` from `AgentService`):

1. `product_entity.create_draft` — any entity type; strict per-type payload validation via `createEntitySchema` + `ProductBrainService`; optional `sourceRefs` attached via `attachSource` (SOURCE-type, same-project validated by the service).
2. `requirement.propose` — REQUIREMENT facade (title defaults from the statement; priority enum-checked) with the same evidence support.
3. `evidence.link` — attaches one validated source reference to a DRAFT entity in the run's project; ACTIVE entities are refused with a plain message.
4. `research_summary.create_draft` — DRAFT document whose content appends a `Sources:` citation list (title/url/excerpt) preserving provenance in the artifact itself.
5. `task_candidates.propose` — validates 1–10 candidates up front, then creates DRAFT TASK entities (no half-validated batches).
6. `plan.create_draft` — renders structured steps (objective, dependencies, expected output, done-when, risks) into a DRAFT plan document.

`TOOL_DEFINITIONS` gained entries for all six; the Plan prompt's tool list includes them, so approved plans can execute workspace operations end-to-end (live E2E still uses the test provider's `artifact.create_draft` plan; the new tools are proven at API level — see limits).

## Tests (Dec 16, 2026)

- API "Subphase 3.2.10" in `main.test.ts`: the acceptance scenario (knowledge.search → requirement.propose with SUPPORTED evidence → opportunity create_draft) completes with DRAFT status, correct project, linked `SOURCE` reference, and provenance runId; drafts visible via normal entity APIs; `evidence.link` succeeds on the draft and is refused on an ACTIVE entity; summary/task/plan tools produce DRAFT artifacts/entities with citations intact; invalid payload FAILED; foreign evidence source FAILED ("not found in this project"); ASK-mode write FAILED (read-only).
- E2E `tests/e2e/workspace-ops.spec.ts`: agent run via API creates the requirement + summary; opening the IDE, Ask cites the agent-created draft entity as a source chip. Agent-mode regression passes.
- Shared/api typecheck pass; api lint clean; build 15/15.

## Limits carried forward

- Panel plan execution uses the test provider's fixed fake plan, so the new tools are not yet reachable from a live panel plan in E2E (provider tool-calling wiring for panel plans is 3.2.13+ territory; API/agent-runtime execution is fully proven).
- If evidence attachment fails after entity creation, the DRAFT entity remains (visible, harmless) and the tool error surfaces in the run — no silent partial success.
- Draft entities are included in Ask context (status ≠ ARCHIVED); reviewers should treat DRAFT-sourced answers accordingly (source chips show the draft's version).
