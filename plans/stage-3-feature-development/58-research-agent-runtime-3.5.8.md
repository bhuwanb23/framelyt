# Stage 3.5.8 — Research Agent Runtime (Implementation Plan)

Status: Implemented against §"Subphase 3.5.8" of the Research Runtime &
Engines plan. Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/research_runtime_&_engines_7a6208eb.plan.md`.

## 1. Verdict on the written plan

Sound with one simplification made explicit: progress is step-list polling
over durable step rows, not streaming or a background queue. The executor
is synchronous and step-bounded by design (no Redis/BullMQ — locked
decision); each `step`/`execute` call advances the run and returns durable
state, so pause/resume and reload-resume are the same code path.

## 2. Requirements

Stepwise agent loop SEARCH → FETCH → EXTRACT → COVERAGE → REFINE → VERIFY →
SYNTHESIZE over an APPROVED plan, reusing 3.5.5 connectors, 3.5.6
acquisition, and 3.5.7 grounded extraction. Limits: 30 steps / 50 sources /
15 min / 5 concurrent fetches / 3 refinement rounds. Explicit stop reasons,
never silent hangs.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`): step kinds
  (`SEARCH|FETCH|EXTRACT|COVERAGE|REFINE|VERIFY|SYNTHESIZE`), step
  statuses, stop-reason enum (`COVERAGE_SATISFIED|BUDGET_EXHAUSTED|
TIME_EXHAUSTED|USER_CANCELLED|TOOLS_UNAVAILABLE|STEP_LIMIT|SOURCE_LIMIT|
FAILED`), runtime limits schema (spec defaults, clamped), `PAUSED` run
  status, run DTO gains `stopReason` + `stepCount`, run-step DTO,
  refinement + synthesis + coverage schemas.
- **Migration** `20261218130000_stage358_research_runtime` (additive):
  `research_runs.stopReason`; new `research_run_steps` table (runId FK
  cascade, seq, kind, status, detailJson, createdAt; unique(runId, seq)).
  No existing tables changed.
- **Runtime service**
  (`apps/api/src/research/research-runtime.service.ts`): all state derived
  from durable step rows (no in-memory cursor). SEARCH consumes plan
  `searchQueries` then refinement queries via `ResearchConnectorsService`
  (`CONNECTOR_NOT_CONFIGURED` → FAILED step + terminal
  `TOOLS_UNAVAILABLE`, evidence preserved). FETCH acquires results through
  `ResearchAcquisitionService.acquireUrl` (robots/hash/dedupe/index
  inherited). EXTRACT auto-runs 3.5.7 `extractClaims` per new source.
  COVERAGE deterministically evaluates plan `coverageCriteria` against
  this run's claim token overlap. REFINE (≤3 rounds) asks the gateway for
  follow-up queries targeting unmet criteria; invalid output stops FAILED
  with prior steps intact. VERIFY re-checks claim quotes against captured
  text, drifting quotes → `OUTDATED` with a review note. SYNTHESIZE asks
  the gateway for findings citing only this run's claim ids (fabricated
  ids dropped) and drafts them as UNVERIFIED findings for human review.
  Every step writes its checkpoint before returning; termination always
  sets `stopReason` + `completedAt`. Session status is not mutated.
- **Endpoints** (additive, same authz: outsider 404 / viewer 403 on
  mutations): `POST …/runs/:runId/step` (409 unless QUEUED/RUNNING),
  `POST …/execute`, `POST …/pause|resume|cancel`, `GET …/steps`.
- **AI test provider** (`packages/ai-core`): deterministic fake handlers
  for `RESEARCH_REFINE_JSON_REQUEST` (queries derived from the unmet
  criteria section) and `RESEARCH_SYNTHESIS_JSON_REQUEST` (findings from
  the supplied CLAIM catalog only).
- **Web** (`research-workspace.tsx`): per-run controls (Execute step,
  Run to completion, Pause, Resume, Cancel, Steps toggle), stop-reason
  banner, coverage progress from the latest COVERAGE step, and a step
  timeline (seq, kind, status, one-line detail summary).

## 4. Verification

- API `Subphase 3.5.8` test (fake search + fake fetch, no network):
  full loop SEARCH→FETCH→EXTRACT→COVERAGE→VERIFY→SYNTHESIZE with
  contiguous seq 1–6, source captured, grounded claims auto-created,
  coverage-satisfied stop reason, drafted findings, pause blocks stepping
  (409), resume continues, terminal run refuses steps (409), cancel
  preserves evidence with `USER_CANCELLED`, tools-unavailable stop with
  evidence intact, outsider 404 / viewer 403, unknown run 404.
- `Subphase 3.5.7` re-run as regression after the runtime touched the
  extraction path.
- E2E research workspace extended: queue run → Run to completion with no
  search provider configured → COMPLETED + `Stopped: TOOLS UNAVAILABLE`
  shown in Execution Activity, Steps timeline shows `SEARCH · FAILED`.
- Typecheck, lint, builds pass.

## 5. Remaining limits

- No live search provider configured (3.5.5): runtime stops
  `TOOLS_UNAVAILABLE` cleanly; execution proof is via fake search/fetch.
- No background queue/streaming: progress is step-list polling; fetches
  run sequentially (batch ≤5).
- Synthesis drafts findings only from this run's claims; human review
  remains the acceptance gate.
