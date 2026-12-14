# Final Stage 2 Check — Sections 17 and 18

Date: Dec 14, 2026. Method: each line in the Stage 2 quality text and done list was checked against code and tests. Two gaps were found and fixed in this pass. The rest was already proven by the subphase tests.

## Gaps found and fixed in this pass

1. **BODY_LIMIT was read but not enforced.** `main.ts` now calls `useBodyParser` with the configured limit for JSON and form bodies. The global error filter maps the parser's too-large error to 413, not 500. Test: a 2 MB JSON body is rejected with 400/413 before routing.
2. **Audit history had no read route.** Audit rows were written by nine services but were readable only in the database. Fix:
   - New nullable `workspaceId` column on `audit_events` (migration `20261214134000_stage212final_audit_workspace`, applied to dev and test DBs).
   - The audit writers in workspaces, projects, product-brain, artifacts, knowledge, context, agent, approvals, and relationships now set it (lookup by entity where needed).
   - New read route `GET /workspaces/:workspaceId/audit?entityId=&limit=` (member only, outsider 404, anonymous 401). Old rows without the link are matched by entity id (workspace, project, entity, artifact, approval, run, relationship ids are collected for that workspace).
   - Shared DTO `AuditEventDto` in `packages/shared/src/audit.ts`.
   - Test: owner reads workspace/project/artifact creation actions, entity filter works, outsider 404, anon 401.

## Section 17 — Quality standards

### Functional quality

| Item                        | Evidence                                                                                                                            | Result |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Required APIs implemented   | 12 subphase route sets live under `/api/v1`; Swagger at `/api/docs` (see 07-api-reference.md)                                       | Pass   |
| Database schema validated   | Prisma validate + migrate deploy on dev and test DBs; 19 models (now with audit workspace link)                                     | Pass   |
| Domain rules enforced       | Strict per-type entity payloads, SUPPORTED-needs-excerpt, relationship rules, approval state machine — all tested 400/403/409 paths | Pass   |
| Existing modules integrated | StudyLoop test chains every layer in one project                                                                                    | Pass   |
| Errors handled predictably  | One error shape, one global filter; 400 validation, 401 anon, 403 role, 404 outsider, 409 stale, 413 oversize (new), 500 internal   | Pass   |

### Security

| Item                                   | Evidence                                                                                          | Result |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| Workspace-scoped access                | AuthorizationService deny-by-default; outsider 404 everywhere incl. new audit route               | Pass   |
| Deny-by-default authorization          | Unknown roles rank 0; no membership = no access                                                   | Pass   |
| No privilege escalation through agents | Tool permission map; agents hold no APPROVE/PUBLISH/EXTERNAL; ASK/PLAN read-only; sandbox staging | Pass   |
| Protected operations require approval  | ACTIVE artifact edits blocked for agents; human owner/admin approval applies changes              | Pass   |
| No secret exposure                     | Diagnostics hides secret values; secret scan 257 files clean; logs redact secret-shaped keys      | Pass   |

### Data integrity

| Item                             | Evidence                                                                                                                                         | Result                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Foreign keys where appropriate   | 59 `@relation` in schema; cascades on project children. ApprovalRequest.stagedChangeId is a plain unique field by design (link enforced in code) | Pass with one noted exception |
| Optimistic concurrency           | Version-guarded updates on workspaces, projects, entities, artifacts, approvals; stale = 409                                                     | Pass                          |
| Transactional writes             | Domain write + outbox/change/audit in caller transactions; rollback test leaves no row                                                           | Pass                          |
| Immutable revisions              | Artifact revisions never edited; restore copies forward; old versions stay readable                                                              | Pass                          |
| Idempotent background processing | Outbox + consumed-event unique key; duplicate dispatch attempts 0; ingest duplicates skipped                                                     | Pass                          |

### AI reliability

| Item                                 | Evidence                                                             | Result |
| ------------------------------------ | -------------------------------------------------------------------- | ------ |
| Structured tool schemas              | Zod per tool; unknown tool = 400                                     | Pass   |
| Tool input validation                | Bad input fails the run, history kept                                | Pass   |
| Source-aware responses               | Context engine carries sources, evidence kinds, hasEvidence          | Pass   |
| Explicit uncertainty                 | uncertaintyLevel high when no evidence; impact items `certain:false` | Pass   |
| Execution limits                     | Max 10 steps, 10 s per step, no auto-retry                           | Pass   |
| Human approval for protected actions | 2.7 sandbox + 2.11 approval workflow                                 | Pass   |

Honest limit (unchanged): no model tool-calling exists yet. Steps are caller-supplied. Real provider calls are not tested; default is the test adapter.

### Testing

| Item                       | Evidence                                                                                      | Result               |
| -------------------------- | --------------------------------------------------------------------------------------------- | -------------------- |
| Unit tests                 | shared 11, config 5, observability 4, ai-core 5, worker 2 — all pass                          | Pass                 |
| API integration tests      | 22 tests in `main.test.ts` (20 subphase/flow + 2 final-check tests), all pass                 | Pass                 |
| Database integration tests | `prisma migrate deploy` on `test.db` runs as the database package test                        | Pass                 |
| Agent tool tests           | 2.6/2.7 blocks inside the API suite (mode rules, sandbox, approval)                           | Pass                 |
| Browser E2E                | Playwright smoke with system Chrome: register, workspace, project, shell, sign out — 1 passed | Pass (one flow only) |
| Regression tests           | The full API suite reruns every subphase flow on each gate                                    | Pass                 |

## Section 18 — Definition of Done

| Item                                                                     | Result                                                                                                                      |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Workspace and project management complete                                | Pass                                                                                                                        |
| Product Brain entities implemented                                       | Pass                                                                                                                        |
| Evidence references supported                                            | Pass                                                                                                                        |
| Product relationships working                                            | Pass                                                                                                                        |
| Project-scoped knowledge retrieval working                               | Pass (keyword only; semantic returns 400 by design)                                                                         |
| Artifact creation / updates / immutable versions / restore / concurrency | Pass                                                                                                                        |
| Context assembly                                                         | Pass                                                                                                                        |
| Ask / Plan / Agent modes                                                 | Pass (caller-supplied steps; no model choice)                                                                               |
| Typed tool registry                                                      | Pass                                                                                                                        |
| Persistent agent runs                                                    | Pass                                                                                                                        |
| Execution cancellation                                                   | Pass for finished-run rule; mid-run timing not stressed                                                                     |
| Permission enforcement                                                   | Pass                                                                                                                        |
| Draft sandbox                                                            | Pass                                                                                                                        |
| Domain events                                                            | Partial: 8 types defined, 2 wired (artifact.created/updated)                                                                |
| Transactional outbox                                                     | Pass                                                                                                                        |
| Relationship traversal                                                   | Pass                                                                                                                        |
| Structured diffs                                                         | Pass                                                                                                                        |
| Impact analysis                                                          | Pass (`certain:false` on every item)                                                                                        |
| Approval requests                                                        | Pass                                                                                                                        |
| Safe change application                                                  | Pass                                                                                                                        |
| Audit history                                                            | Pass after this pass (route + workspace link + tests). Rows before this pass link by entity id                              |
| Integration tests passing                                                | Pass (StudyLoop + 22 API tests)                                                                                             |
| Security tests passing                                                   | Pass within suite scope                                                                                                     |
| Reliability tests passing                                                | Pass for in-process equivalents. Database/Redis/worker restarts NOT live-tested (no Docker, no Redis on this machine)       |
| Performance baseline recorded                                            | Pass (08-validation-results.md; all seven targets pass locally, N=20)                                                       |
| Documentation updated                                                    | Pass (this pack + tracker)                                                                                                  |
| Docker environment operational                                           | **Not proven.** Dockerfile and compose.yaml exist. `docker` command is not installed here, so `docker compose up` never ran |
| CI pipeline passing                                                      | **Not proven.** `.github/workflows/ci.yml` exists and mirrors local gates. It has never run on GitHub                       |

## Gates after this pass (Dec 14, 2026)

- Build 15/15, typecheck 21/21, lint 15/15 (one pre-existing web warning, no errors).
- Tests: 30 tasks pass. API 22 tests.
- Secret scan: 257 files clean.
- Browser E2E: 1 passed.

## Verdict

Stage 2 is complete as an engineering gate inside this machine's limits: the full workflow passes, and critical security and data-integrity checks succeed in tests. Two done-list lines stay unproven and are recorded plainly: Docker operational, CI passing. They need a machine with Docker and a GitHub run. They do not block Stage 3 feature work, but no one may claim them as done until they run.

Stage 3 may start. Suggested first slice is in `10-stage3-readiness.md`.
