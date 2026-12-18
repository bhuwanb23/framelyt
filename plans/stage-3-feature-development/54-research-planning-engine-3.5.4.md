# Stage 3.5.4 — Research Planning Engine (Implementation Plan)

Status: Implemented against §"Subphase 3.5.4" of `docs/plans/stage_3.5.md`
(subphase 3.5.4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The plan extends the 3.5.3 plan row instead of adding a second plan
store: same `research_plans` table, new versions on edit. The blueprint
step schema (questions, sourceTypes, dependencies, expectedOutputs,
completionCriteria) is added as optional fields with empty-list defaults so
plans stored by 3.5.3 still parse. Only the test AI provider runs live, so
the fake provider supplies a deterministic 6-step plan behind the
`RESEARCH_PLAN_JSON_REQUEST` marker (same pattern as 3.2.5/3.4.6/3.4.15).

## 2. Requirements

Objective decomposition, research questions, source strategy, search query
planning, dependency mapping, budget estimation, time limits, coverage
criteria, editable plan, plan approval. Gate: bounded, editable plan with
clear questions, source requirements, and completion criteria.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  - `researchPlanBudgetSchema` (estimatedSources, estimatedToolCalls,
    tokenBudget, timeLimitMs).
  - Step schema gains `questions`, `sourceTypes`, `dependencies`,
    `expectedOutputs`, `completionCriteria` (defaults `[]`, old plans
    parse). Plan schema gains `searchQueries`, `coverageCriteria`, `budget`.
  - `researchPlanEditRequestSchema` for plan edits.
- **Fake provider** (`packages/ai-core/src/index.ts`): deterministic
  6-step plan for `RESEARCH_PLAN_JSON_REQUEST` (context, scope, discover,
  capture, synthesize, challenge+report). Steps name only registered tools
  and include questions, source types, dependencies (step-1 → step-2 →
  ... chain), expected outputs, completion criteria; plus search queries,
  coverage criteria, and a budget. Same input gives the same plan.
- **API** (`apps/api/src/research/`):
  - `POST /research/:id/plan` now calls `AiGatewayService.generateStructured`
    with the session question, capability, depth, scopes, limits, and
    allowed tool list. Output is validated with `researchPlanSchema`;
    invalid output is 400 and nothing is saved.
  - Scope fields (`inScope`, `outOfScope`, `missingInformation`) are always
    derived from the session, never from the model (missing scopes are
    listed as missing information, never invented).
  - Plan graph validation: duplicate ids, unknown or self dependencies, and
    cycles are 400.
  - Budget is clamped to the session limits (sources, tool calls, token
    budget, duration); depth sets the fallback estimate.
  - `PATCH /research/:id/plan` edits the plan (summary, steps, queries,
    coverage, budget), validates the graph, stores a new version, and sets
    the session back to PLANNED (an edit of an APPROVED plan resets
    approval). Allowed while DRAFT/PLANNED/APPROVED; viewer 403, outsider 404.
  - Audit: `research.plan.created` / `research.plan.edited`.
- **Web** (`research-workspace.tsx`): plan view shows summary, budget,
  search queries, coverage, and per-step questions, source types,
  dependencies, expected outputs, and completion criteria. "Edit plan"
  opens inline inputs for objective, questions, and completion criteria;
  "Save plan" stores a new version and shows the new plan number.

## 4. Verification

- API `Subphase 3.5.4` test: 6-step plan with all blueprint fields,
  registered tools only, dependency chain, clamped budget against tight
  session limits, PLANNED status, edit → v2, unknown dependency / cycle /
  duplicate / empty steps → 400 with no version stored, approved plan edit
  resets to PLANNED, viewer 403, outsider 404.
- API `Subphase 3.5.3` test still passes with the AI plan.
- Web typecheck, lint, and `next build` pass; E2E research workspace
  covers edit plan → v2.

## 5. Remaining limits

- Only the test provider is live; real providers must return valid JSON
  (invalid output is refused).
- No per-step regenerate or plan comparison UI; edits replace the whole
  step list in one new version.
- Coverage criteria are recorded and shown; automatic coverage checking
  arrives with verification/synthesis (3.5.14–3.5.16).
