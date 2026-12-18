# Stage 3.5.1 — Research Architecture (Implementation Plan)

Status: Implemented against §"Subphase 3.5.1" of `docs/plans/stage_3.5.md`
(subphase 3.5.1). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Every named platform component in 3.5.1.1 exists and is reusable
(Agent Runtime, Context Engine, Tool Registry, Product Brain, Knowledge
Retrieval, Artifact Engine, Document Studio, Event System, Approval Engine,
Jobs/worker). The "no duplicate agent orchestration" rule is adopted as
ADR-3.5-1. Corrections against the machine: the database is SQLite via
Prisma (not PostgreSQL), Stage 3.3 is not built, and real web search/fetch
is configured-endpoint only (no live key here). Redis/BullMQ has an
in-process fallback, so research does not require Redis.

## 2. Requirements

- 3.5.1.1 Audit existing platform services.
- 3.5.1.2 Define `ResearchService` contract with authenticated actor context,
  project authorization, and explicit execution limits.
- 3.5.1.3 Define ownership boundaries (what research owns vs. existing
  services).
- 3.5.1.4 Define research events.
- Acceptance gate: typed contracts, integration with existing services, no
  duplicate orchestration.

## 3. Implemented (Dec 18, 2026)

- `packages/shared/src/research.ts` (new, exported from `index.ts`):
  - Capabilities: `MARKET`, `COMPETITOR`, `CUSTOMER`, `PRODUCT_DISCOVERY`,
    `TECHNICAL`, `BUSINESS`, `INDUSTRY`, `VALIDATION`; depth
    `quick|standard|deep`.
  - Session status: `DRAFT`, `PLAN_READY`, `APPROVED`, `RUNNING`, `COMPLETED`,
    `FAILED`, `CANCELLED`.
  - Explicit limits (`researchLimitsSchema`): `maxSources` (default 30),
    `maxToolCalls` (60), `maxFindings` (50), `maxDurationMs` (600000),
    `tokenBudget` (4000), `allowExternalActions: false` (literal).
  - `createResearchInputSchema`; `researchPlanSchema` (scope, out-of-scope,
    missing information, 1–20 steps; each step names only registered
    `toolNameSchema` tools); `researchSourceSchema` (kind, url, publisher,
    timestamps, `contentHash`, trust); `researchFindingSchema` (explicit
    status `SUPPORTED/UNVERIFIED/CONTRADICTED/ASSUMPTION`, source ids);
    session/run DTOs.
  - `researchEventTypeSchema` with 10 event names (the 7 examples plus
    `plan.ready`, `run.cancelled`, `report.generated`).
  - `ResearchService` interface + `ResearchActorContext` +
    `ResearchExecutionOptions` (create/plan/execute/getSources/getFindings/
    generateReport/cancel), documented to delegate to existing services.
- `packages/shared/src/research.test.ts` (new): 4 contract tests — defaults
  and safe limits; reject empty question / bad capability / external
  actions; plan validation with known tools only and ≥1 step; finding
  status/source ids and event names.
- `docs/03-architecture/research-studio-architecture.md` (new): platform
  audit table, ownership boundaries, service contract mapping, events,
  domain shapes, hard boundaries from `stage_3.5.md`, data-flow mermaid,
  22-subphase wave map, ADRs 3.5-1..6, known bounds.
- `docs/07-development-plan/03-progress-tracker.md`: 3.5.1 row added.

No API route, table, migration, or web UI in 3.5.1 (architecture gate, same
shape as 3.4.1).

## 4. Verification

- `@onesource/shared` tests pass (new research contract tests included).
- `@onesource/shared` typecheck/build pass.
- Existing tests unaffected (no existing runtime code changed).

## 5. Remaining limits

- Contracts only: no research session persistence, routes, worker jobs, or
  UI yet (3.5.2–3.5.3 onward).
- Research events are typed but not dispatched to the Stage 2 outbox until
  the persistence subphase.
- Live external research is not proven here (no `WEB_SEARCH_API_URL`
  configured; test AI provider only).
