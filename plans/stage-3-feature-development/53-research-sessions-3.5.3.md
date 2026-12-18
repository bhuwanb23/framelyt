# Stage 3.5.3 — Research Projects & Sessions (Implementation Plan)

Status: Implemented against §"Subphase 3.5.3" of `docs/plans/stage_3.5.md`
(subphase 3.5.3). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The endpoint list is small and fits the existing authz model
(project access first: outsider 404, viewer 403 on writes, anonymous 401).
Two practical additions were required to make the workspace and the
acceptance gate real:

- `POST /research/:id/sources` and `POST /research/:id/findings` (with
  `POST /research/:id/findings/:findingId/save-to-brain` and
  `GET /research/:id/runs`) so sources, findings, and Product Brain saves
  can be persisted and inspected now. Automated capture replaces manual
  entry in 3.5.5/3.5.6.
- The core entity list names ten entities. Five are implemented here
  because only they have data in this subphase: session, plan, run,
  source, finding, plus the claim-to-source link table `ResearchEvidence`.
  Question text lives on the session; `ResearchReport` arrives with
  Document Studio reporting (3.5.16/3.5.18), `ResearchMonitor` with 3.5.19,
  and separate claim extraction with 3.5.7. No empty tables were created.

## 2. Requirements

Persistent structured research: session metadata (workspace, project,
objective/question, geographic/industry/time scope, research type, status,
owner, timestamps), lifecycle DRAFT → PLANNED → APPROVED → RUNNING →
PAUSED → COMPLETED / FAILED / CANCELLED, and the listed routes. Gate:
sessions survive restarts, keep sources and findings, stay isolated to
authorized projects.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`, exported):
  session status enum now matches the blueprint lifecycle
  (`DRAFT, PLANNED, APPROVED, RUNNING, PAUSED, COMPLETED, FAILED,
CANCELLED`); scoped metadata on create/update; `createResearchRequestSchema`
  (project id from the path); `updateResearchRequestSchema`;
  `researchPlanDtoSchema`; `createResearchSourceInputSchema`;
  `createResearchFindingInputSchema`; session detail with `latestPlan` and
  `counts`; run DTO/status; finding DTO with `brainEntityId`.
- **Database** (migration `20261218120000_stage353_research`, applied to
  dev.db and test.db): `research_sessions`, `research_plans`,
  `research_runs`, `research_sources`, `research_findings`,
  `research_evidence` (unique finding+source link). Cascade deletes;
  indexes on project/updatedAt, session/createdAt, evidence source.
- **API** (`apps/api/src/research/`, wired in `AppModule`):
  - `POST /api/v1/projects/:id/research` — create (member+; archived
    project 400; workspace/project from path; defaults for depth and
    limits; title defaults to the question).
  - `GET /api/v1/projects/:id/research` — list newest first, project
    scoped, returns detail with counts.
  - `GET /api/v1/research/:id` — detail (session + latest plan + counts).
  - `PATCH /api/v1/research/:id` — metadata edits + guarded lifecycle:
    PLANNED→APPROVED, non-terminal→CANCELLED, RUNNING↔PAUSED; other jumps
    400; terminal sessions 400.
  - `POST /api/v1/research/:id/plan` — baseline deterministic plan
    (2–3 steps naming registered tools only, in/out of scope, missing
    scopes listed as missing information), version increments, session
    becomes PLANNED. Allowed only in DRAFT/PLANNED. AI planning engine
    arrives in 3.5.4.
  - `POST /api/v1/research/:id/runs` — needs a plan and APPROVED status;
    creates a QUEUED run with the session limits (execution engine arrives
    in 3.5.8). `GET .../runs` lists runs.
  - `GET/POST .../sources` — source kind/url/title/publisher/author/
    excerpt/trust, SHA-256 content hash computed server-side,
    EXTERNAL_URL requires a url, source limit enforced.
  - `GET/POST .../findings` — status UNVERIFIED/SUPPORTED/CONTRADICTED/
    ASSUMPTION; SUPPORTED/CONTRADICTED need at least one source; every
    source id must belong to the same session; evidence links stored in
    `research_evidence`; finding limit enforced.
  - `POST .../findings/:findingId/save-to-brain` — creates a DRAFT INSIGHT
    through `ProductBrainService` (title = finding statement, evidence
    summary with sources + session), stores `brainEntityId`, idempotent,
    writes audit event.
  - Audit rows: `research.session.created`, `research.session.updated`,
    `research.plan.created`, `research.plan.approved`, `research.run.queued`,
    `research.source.captured`, `research.finding.created`,
    `research.finding.saved_to_brain`.
  - Authz on every route: project access first (outsider 404, missing
    session 404), viewer reads 200 / writes 403, anonymous 401.

## 4. Verification

- API `Subphase 3.5.3` integration test (new, in `apps/api/src/main.test.ts`)
  covers: input validation, full metadata create, list isolation across
  projects, read, invalid lifecycle jumps, viewer 200/403, outsider 404 on
  every route, anonymous 401, plan content + PLANNED, runs blocked before
  approval and queued after, source validation + hash, foreign-session
  source rejection, finding evidence rules, brain save DRAFT insight +
  idempotency, direct SQLite persistence checks (session, evidence),
  fresh-read counts/sources/findings, cancel lifecycle.
- Web: `next build` passes; E2E `tests/e2e/research-workspace.spec.ts`
  covers create → plan → approve → queue run → source/filter → finding →
  Product Brain → second session → compare → export → reload/resume.
- Shared contract tests (`packages/shared/src/research.test.ts`) 7 pass;
  shared/database/api/web typecheck pass.

## 5. Remaining limits

- Run execution is not built here: runs are persisted as QUEUED; the
  research agent runtime that consumes them arrives in 3.5.8.
- Plan generation is a deterministic baseline; AI planning (decomposition,
  questions, dependencies, budget) arrives in 3.5.4.
- External capture is manual entry only; connectors are 3.5.5 and the
  acquisition pipeline (fetch, normalize, dedupe, index) is 3.5.6.
- Research events are written as audit rows; the Stage 2 outbox event
  types are not widened yet.
- No edit/delete routes for sources or findings yet.
