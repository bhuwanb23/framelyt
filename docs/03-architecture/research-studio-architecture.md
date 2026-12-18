# Research Studio Architecture (Stage 3.5)

Status: 3.5.1 architecture gate. 3.5.2 (Research Workspace), 3.5.3
(persistent sessions, plans, runs, sources, findings), 3.5.4 (AI research
planning engine with editable plans and validation), 3.5.5 (external
research connectors), 3.5.6 (source acquisition pipeline), and 3.5.7
(evidence repository: claims, excerpts, review, history, comparison) are
implemented Dec 18, 2026. Next: 3.5.8 (research agent runtime) per
`docs/plans/stage_3.5.md`. Contracts live in `packages/shared/src/research.ts`.

Guiding rule: **extend, don't duplicate.** Research uses the existing Agent
Runtime, Tool Registry, AI Context Engine, Knowledge Engine, Product Brain,
Document Studio, Event System, Approval Engine, and Jobs service. Research
adds a domain for investigations (sessions, plans, sources, findings) only.

## 1. Audit of existing systems (3.5.1.1)

| System               | Where                                                                    | Reuse for Research Studio                                                                                                          |
| -------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Agent Runtime        | `apps/api/src/agent/agent.service.ts`, `packages/shared/src/agent.ts`    | Runs research steps as normal agent runs (state machine, events, cancel, capacity limits, orphan recovery). No new orchestrator.   |
| AI Context Engine    | `apps/api/src/context/context.service.ts`                                | Builds grounded context for planning and report writing. Untrusted web text goes through injection scan + masking (already there). |
| Tool Registry        | `apps/api/src/agent/tools.service.ts`, `toolNameSchema`                  | Research plans may only name registered tools. `web.search` and `web.fetch_page` already exist with SSRF/allowlist/rate guards.    |
| Web Research Service | `apps/api/src/agent/web-research.service.ts`                             | Source retrieval: configured search endpoint, guarded page fetch, untrusted output flags. No second fetcher.                       |
| Product Brain        | `apps/api/src/product-brain/`, `packages/shared/src/product-brain.ts`    | Existing entities with DRAFT/ACTIVE states. Research findings can be proposed as DRAFT entities; approval stays human.             |
| Knowledge Retrieval  | `apps/api/src/knowledge/knowledge.service.ts`                            | Keyword search (`knowledge.search`) and ingestion; captured sources index here for evidence lookup.                                |
| Artifact Engine      | `apps/api/src/artifacts/artifacts.service.ts`                            | Reports are DOCUMENT artifacts with immutable revisions and optimistic concurrency.                                                |
| Document Studio      | `apps/api/src/documents/`                                                | Reports use `DocumentsService` (ProseMirror JSON), citations, versions, export. No separate report store.                          |
| AI Gateway           | `apps/api/src/ai/ai.service.ts`, `packages/ai-core`                      | Structured plans and generations; test provider runs live, real providers need keys.                                               |
| Event System         | `apps/api/src/events/events.service.ts`, `packages/shared/src/events.ts` | Outbox with at-least-once delivery and idempotent handlers. Research event names are defined now; wiring lands with persistence.   |
| Approval Engine      | `apps/api/src/agent/approvals.service.ts`, `staged-changes.service.ts`   | Human approval for plans that change approved content; research never auto-approves.                                               |
| Background Worker    | `apps/api/src/jobs/jobs.service.ts`, `apps/worker/src/main.ts`           | Jobs in-process fallback + BullMQ path when Redis is present. Monitoring and scheduled research reuse this; no new queue.          |

Notes from the audit:

- The database is SQLite via Prisma (not PostgreSQL), and BullMQ runs with an
  in-process fallback when Redis is absent (ADR-3.4-5 carries forward).
- Stage 3.3 (Product Brain & Context Retrieval) is not built; research uses
  the Stage 2 Product Brain and Context Engine as they are.
- Only the test AI provider runs live here; real web search needs
  `WEB_SEARCH_API_URL` and is not configured on this machine.

## 2. Ownership boundaries (3.5.1.3)

| Component                   | Owner                     | Research does NOT own                           |
| --------------------------- | ------------------------- | ----------------------------------------------- |
| Research sessions and plans | **Research domain**       | —                                               |
| Sources and findings        | **Research domain**       | —                                               |
| Model execution             | Existing Agent Runtime    | No parallel run loop, no second state machine.  |
| External tools              | Existing Tool Registry    | No unregistered fetch/search code paths.        |
| Source indexing             | Existing Knowledge Engine | No separate full-text store for evidence.       |
| Product entities            | Existing Product Brain    | No direct ACTIVE entity writes; proposals only. |
| Reports                     | Existing Document Studio  | No second report/revision store.                |
| Approval                    | Existing Workflow Engine  | Agents never approve or publish.                |
| Background execution        | Existing Jobs / BullMQ    | No ad-hoc timers or unbounded loops.            |

## 3. Service contract (3.5.1.2)

Typed in `packages/shared/src/research.ts` as `ResearchService`,
`ResearchActorContext`, and `ResearchExecutionOptions`.

| Operation                              | Contract                                                        | Delegates to (later subphase)                |
| -------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| `create(context, input)`               | Creates a session from question + capability + depth + limits.  | Research session store (3.5.3)               |
| `plan(context, sessionId)`             | Produces one strict `ResearchPlan` using registered tools only. | AI Gateway structured call + context (3.5.4) |
| `execute(context, sessionId, options)` | Runs only from an APPROVED plan, inside explicit limits.        | Agent Runtime from approved plan (3.5.8)     |
| `getSources(context, sessionId)`       | Captured sources with retrieved timestamp and content hash.     | Evidence repository (3.5.7)                  |
| `getFindings(context, sessionId)`      | Findings with explicit status and source ids.                   | Evidence repository (3.5.7)                  |
| `generateReport(context, sessionId)`   | Creates/updates a DOCUMENT artifact in Document Studio.         | `DocumentsService` (3.5.16 / 3.5.18)         |
| `cancel(context, runId)`               | Cancels the active run; terminal runs are a no-op.              | `AgentService.cancelRun`                     |

Rules for every operation:

- An authenticated actor context is required. The service checks project
  access first: outsider 404, viewer 403 on writes, anonymous 401 (guard).
- Execution limits are explicit and finite (`researchLimitsSchema`):
  `maxSources`, `maxToolCalls`, `maxFindings`, `maxDurationMs`, `tokenBudget`,
  and `allowExternalActions: false` (literal). Requests may lower limits,
  never raise them.
- A plan must be in `APPROVED` state before `execute`; a session runs one
  active run at a time.

## 4. Research events (3.5.1.4)

Defined as `researchEventTypeSchema` in shared contracts:

`research.session.created`, `research.plan.ready`, `research.plan.approved`,
`research.run.started`, `research.source.captured`, `research.finding.created`,
`research.run.completed`, `research.run.failed`, `research.run.cancelled`,
`research.report.generated`.

Payloads carry ids and counts only (never full source text or secrets).
Wiring to the outbox `EventsService` happens with the first persistent
subphase (3.5.3), not in this architecture gate.

## 5. Domain shapes

- **Session** — project-scoped investigation with capability, depth, status
  (`DRAFT → PLANNED → APPROVED → RUNNING → PAUSED → COMPLETED/FAILED/CANCELLED`).
- **Plan** — summary, in-scope, out-of-scope, missing information, and up to
  20 steps. Each step names a capability, registered tools, expected output,
  and a completion condition.
- **Source** — URL/publisher/timestamps, `contentHash`, trust
  (`PRIMARY/SECONDARY/UNVERIFIED`), and kind (`EXTERNAL_URL`, `KNOWLEDGE`,
  `PRODUCT_BRAIN`, `UPLOAD`).
- **Finding** — a statement with explicit status (`SUPPORTED`, `UNVERIFIED`,
  `CONTRADICTED`, `ASSUMPTION`) and the source ids that back or contradict it.

## 6. Hard boundaries (from §Scope of `stage_3.5.md`)

The research agent must not:

- Invent market sizes, statistics, or customer quotations.
- Present estimated figures as measured facts.
- Treat search snippets as sufficient evidence for major conclusions.
- Claim that absence of evidence proves a market gap.
- Bypass website access controls or paywalls.
- Publish findings as approved product decisions automatically.
- Perform purchases, outreach, or other external actions without explicit
  authorization (blocked by `allowExternalActions: false`).
- Continue autonomous research indefinitely (bounded by limits and duration).

How the design enforces them: findings carry an explicit status and source
ids (no unsourced "fact"); captured web text is untrusted and passes the
existing injection scan/masking; writes go through DRAFT entities or staged
approvals; every run has finite limits; external actions are disallowed by
contract.

## 7. Data flow

```mermaid
flowchart LR
  user["Research user"] -->|"create / plan / execute"| rs["ResearchService"]
  rs -->|"context"| ctx["Context Engine"]
  rs -->|"structured plan"| ai["AI Gateway"]
  rs -->|"approved plan steps"| agent["Agent Runtime"]
  agent -->|"registered tools"| tools["web.search / web.fetch_page / knowledge.search"]
  tools --> web["WebResearchService"]
  rs -->|"sources + findings"| db["Research tables (3.5.3+)"]
  db -->|"index"| knowledge["Knowledge Engine"]
  rs -->|"report"| docs["DocumentsService (Document Studio)"]
  rs -->|"events"| events["Event Service / outbox"]
  agent -->|"staged changes"| approvals["Approval Engine"]
```

## 8. Roadmap mapping (22 subphases, six waves)

| Wave | Subphases     | Outcome                                             |
| ---- | ------------- | --------------------------------------------------- |
| 1    | 3.5.1–3.5.4   | Architecture, workspace, sessions, planning         |
| 2    | 3.5.5–3.5.7   | Connectors, source capture, evidence repository     |
| 3    | 3.5.8–3.5.12  | Agent runtime and research engines                  |
| 4    | 3.5.13–3.5.16 | Technical research, verification, critic, synthesis |
| 5    | 3.5.17–3.5.19 | Product Brain, artifact workflows, monitoring       |
| 6    | 3.5.20–3.5.22 | UX controls, security/cost/reliability, E2E         |

## 9. Architecture decision records

- **ADR-3.5-1 Extend, don't duplicate.** Research orchestration reuses the
  Agent Runtime and Tool Registry; research adds sessions, plans, sources,
  findings only. A separate research agent loop would fork permissions,
  approvals, events, and capacity limits.
- **ADR-3.5-2 Human approval gates execution.** A plan is proposed, then a
  person approves it before a run starts. This matches Stage 3.2 Plan/Agent
  mode and the "AI proposes, humans approve" rule.
- **ADR-3.5-3 Evidence state is explicit.** Findings are stored with a status
  (`SUPPORTED/UNVERIFIED/CONTRADICTED/ASSUMPTION`) and source ids, so the UI
  can never show an unsourced claim as a measured fact.
- **ADR-3.5-4 Sources are untrusted input.** External text passes through the
  existing injection flags and masking, and reaches Knowledge only through the
  existing ingest path; no raw external text is treated as trusted context.
- **ADR-3.5-5 Keep SQLite/Prisma, modular monolith, in-process fallback.**
  New research tables arrive with 3.5.3. No Redis/Docker requirement and no
  new queue in this feature; monitoring reuses Jobs when built (3.5.19).
- **ADR-3.5-6 Research reports are Document Studio artifacts.** Reports use
  `DocumentsService` (ProseMirror JSON, revisions, citations, export) so
  Living Documents, versioning, and export work without new code paths.

## 10. Known bounds

- No research tables, API routes, or UI exist yet in 3.5.1. Only contracts
  and this architecture document are added.
- Real web search/fetch needs `WEB_SEARCH_API_URL` (not configured here).
  Live-proof claims for external research wait until a provider is set.
- Stage 3.3 (Product Brain & Context Retrieval) is not built; later research
  subphases depend on the existing Stage 2 Product Brain.
- Semantic search is still 400 by design (keyword only).
- Research events are typed but not yet dispatched to the outbox.

## 11. Implemented in 3.5.2–3.5.3 (Dec 18, 2026)

- **Persistence** (migration `20261218120000_stage353_research`):
  `research_sessions`, `research_plans`, `research_runs`,
  `research_sources`, `research_findings`, `research_evidence`. Remaining
  blueprint entities arrive with their owning subphases: claim extraction
  and review (3.5.7), report rows (3.5.16/3.5.18), monitors (3.5.19).
- **API** (`apps/api/src/research/`): project-scoped create/list, get,
  patch (guarded lifecycle transitions), baseline plan generation,
  run queueing (QUEUED only; execution is 3.5.8), source add/list with
  SHA-256 content hash and source limit, finding add/list with explicit
  evidence status and same-session source links, finding-to-Product-Brain
  DRAFT insight save (idempotent, audited). Outsider 404, viewer 403 on
  writes, anonymous 401 on every route.
- **Web** (`apps/web/src/components/ide/research/`): Research Workspace
  rendered from the "Research" feature section and from
  `research:<sessionId>` tabs (multiple tabs, restored with the session).
  Navigator, workbench, agent panel, and execution activity regions.
- **Deliberate boundaries kept:** `allowExternalActions: false`; plans
  name registered tools only; supported/contradicted findings require
  evidence; manual source entry only until 3.5.5/3.5.6; baseline plan text
  states that AI planning is 3.5.4; agent panel states execution is 3.5.8;
  usage/cost shown as not measured (test provider).
- **Events:** audit rows written for session/plan/run/source/finding
  actions. Outbox `EventType` widening is still pending (3.5.8+).

## 12. Implemented in 3.5.4–3.5.5 (Dec 18, 2026)

- **3.5.4 planning engine:** `POST /research/:id/plan` uses
  `AiGatewayService.generateStructured` with session scopes, depth, limits,
  and the allowed tool list; output is validated by schema. Steps carry
  questions, sourceTypes, dependencies (graph validated: duplicates,
  unknown/self deps, cycles are 400), expectedOutputs, and completion
  criteria; plans carry searchQueries, coverageCriteria, and a budget
  clamped to the session limits. `PATCH /research/:id/plan` stores an
  edited plan as a new version and resets the session to PLANNED. Scope and
  missing-information fields are always derived from the session, never
  from the model. Test provider fake supplies a deterministic 6-step plan.
- **3.5.5 connectors:** `ResearchConnectorsService` registry over the
  existing guarded `WebResearchService` (configured search endpoint +
  guarded page fetch). Connector categories are declared with truthful
  capabilities; env var names (never values) appear in descriptors;
  errors are normalized to coded `ConnectorError` responses; one bounded
  retry on transient failures; rate limiting reuses the existing per-user
  limiter; logs carry ids, counts, durations only; health reports
  configuration truth. Routes: `GET /research/connectors`,
  `GET /research/connectors/health`,
  `POST /research/connectors/:connectorId/search`, `.../fetch`. News and
  repository providers remain unconfigured (no licensed credentials).

## 13. Implemented in 3.5.6–3.5.7 (Dec 18, 2026)

- **3.5.6 acquisition pipeline:** guarded fetch hardened with 512 KB
  streamed download cap, cloud metadata host blocks, page metadata parsing,
  and cached robots.txt enforcement. `ResearchAcquisitionService` runs
  discover -> validate URL/robots -> fetch -> metadata -> sanitize/normalize
  -> SHA-256 -> session dedupe -> version -> snapshot or excerpt (retention
  mode `RESEARCH_SNAPSHOT_MODE`) -> `KnowledgeService.ingest` indexing.
  Sources store original/canonical URL, title, publisher, author, publish
  date, retrieval time, content type, hash, extraction status, version,
  chunk count, injection flags. Failed fetches store metadata and status
  only (no content, no indexing). Manual captures use the same hash,
  snapshot, and indexing rules.
- **3.5.7 evidence repository:** `ResearchClaim` rows (source, text, quote,
  status, origin, normalized text) are separate from raw sources;
  `ResearchEvidence` can link a finding to a source and/or claim with the
  exact quote excerpt; `ResearchClaimHistory` is append-only (CREATED,
  UPDATED, STATUS_CHANGED, REVIEWED, LINKED). Claim extraction goes through
  the AI gateway and drops any quote not present in the captured source
  text. Repository view returns sources, claims, finding evidence,
  duplicate claim groups, and marked contradictions; source comparison
  covers 2-5 sources; findings link claims and stay grounded.
