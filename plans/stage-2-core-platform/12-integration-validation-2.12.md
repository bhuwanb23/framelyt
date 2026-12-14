# Subphase 2.12: Integration, Validation, and Handoff

User text received Dec 14, 2026. Final Stage 2 completion gate.
No new product features. One end-to-end test, reliability/security proof inside existing tests, local timing numbers, handoff docs.

## Scope as sent

- 2.12.1 End-to-end workflow on sample project StudyLoop (student productivity app): workspace, project, research notes, ingest, entities, evidence link to requirement, document artifact, ask AI, agent proposes update, impact report, review, approve, apply, verify new version, inspect audit history.
- 2.12.2 Security validation: workspace isolation, project authorization, agent permission enforcement, protected artifact modification, approval restrictions, prompt injection resistance, secret handling.
- 2.12.3 Reliability validation: database restart, Redis restart, worker restart, agent cancellation, duplicate event delivery, failed job retries, concurrent artifact updates, partial workflow failures.
- 2.12.4 Performance baseline: local targets (workspace/entity/artifact retrieval p95 < 300 ms; relationship traversal p95 < 500 ms; knowledge retrieval p95 < 1 s; impact analysis p95 < 1 s; agent tool dispatch p95 < 500 ms). Targets to benchmark, not guarantees. AI model latency measured separately.
- 2.12.5 Handoff docs: architecture diagrams, schema docs, Product Brain contracts, agent runtime docs, tool permission matrix, event contracts, API docs, integration test results, known limitations, Stage 3 readiness report.
- Acceptance: full workflow passes; critical security, reliability, data-integrity checks succeed.

## Build decisions (this repo)

- SQLite stays. No Docker, no Redis on this machine (user rule from 1.10/2.x: code it, skip live test, say so). Restart tests that need a server process are replaced by honest equivalents below. Nothing is faked.
- One new API test `Phase 2.12` in `apps/api/src/main.test.ts` runs the full StudyLoop workflow in one project. Steps map to real routes only:
  1. Register owner. Create workspace + StudyLoop project.
  2. Ingest research notes as TEXT (2.4 ingest). Search returns the note passage.
  3. Create SOURCE entity from the notes (kind INTERVIEW), INSIGHT, REQUIREMENT "Daily study reminder", TASK.
  4. Link: requirement SUPPORTED_BY source with excerpt (2.2 rule), requirement DERIVED_FROM insight, task IMPLEMENTS requirement.
  5. Create document artifact "StudyLoop spec v1" mentioning the requirement title.
  6. Ask AI: `POST /projects/:id/context` with selected requirement (2.5). Assert context contains requirement + SUPPORTED evidence, system prompt forbids guesses. Also `POST /ai/generate` with the test provider returns provider=test (AI latency excluded from p95 targets; no paid key here).
  7. Agent AGENT run: step `artifact.update_draft` on the spec (DRAFT) proposes content "StudyLoop spec v2 ...". Assert output staged, `applied:false`, artifact still v1.
  8. Impact: `POST /entities/:id/impact` on requirement. Assert task DIRECT_DEPENDENCY `certain:false`, artifact mentioned, note says inferred not guaranteed.
  9. Review: list approvals, find the linked DRAFT, GET it (preview before/after), submit, approve as owner.
  10. Verify: artifact v2 content is the proposal; artifact change history has the record; versions list has 2.
  11. Inspect history: project events show artifact.created then artifact.updated; project changes show artifact + relationship records from the flow. Note honestly: there is no audit-history HTTP route in Stage 2. The test asserts the visible history surfaces that exist (changes, events, staged/approval states) and the docs list the missing audit route as a known limitation. Audit rows themselves are written by every step (2.7-2.11) but readable only in the database.
  12. Security spot checks inside the same test: outsider 404 on project reads, member approve 403 (reuse pattern: add second user as member, approve attempt on a fresh draft), agent ASK write attempt fails with nothing created, ACTIVE artifact agent edit fails (protected artifact), injection-flagged context (note with "ignore previous instructions" + email) still flags and masks in context output, diagnostics response contains no secret value.
  - Prompt injection check lives in the context step: ingest a second evil note first, then build context and assert `injectionFlags` non-empty and email masked. This proves 2.5 defense inside the full flow, not only in the 2.5 test.
- Reliability equivalents (honest, no fake restarts):
  - Database restart: no server process exists for SQLite. Equivalent proof: tests run against a migrated test.db file; the 2.8 rollback test already proves a failed transaction leaves no partial row. In the 2.12 test, add a partial-failure check: a stale artifact patch (409) mid-workflow leaves content and version unchanged, then the workflow continues and succeeds. Document that a true process restart test needs Docker/PostgreSQL (deferred).
  - Redis restart / worker restart: no Redis or Docker here. Proof stays as built: in-process queue fallback with clear log, BullMQ code path present, job retry test (diagnostic-fail attempts=3) in the standard suite. Document as not live-tested. Do not claim restart recovery.
  - Agent cancellation: covered in 2.6 test (cancel on finished run stays COMPLETED). The 2.12 test adds one cancel call on the finished StudyLoop agent run and asserts state stays COMPLETED.
  - Duplicate event delivery: covered in 2.8 (second dispatch attempted=0, consumed unique). 2.12 asserts project events order only. No new proof claimed.
  - Failed job retries: standard suite job test. Referenced in docs, not re-run as restart proof.
  - Concurrent artifact updates: stale patch 409 in-flow (above) + 2.3/2.11 tests. Data integrity: versions immutable, restore copies forward (2.3 test).
- Performance baseline (2.12.4): script `scripts/perf-baseline.mjs` at repo root. Starts nothing; expects the API already running on :4000 with a session cookie passed by env, OR runs in-process timings? Simpler honest path: the script uses `fetch` against a reachable API and needs auth. To keep it runnable here, the script signs in with env `PERF_EMAIL`/`PERF_PASSWORD` if set, else signs up a throwaway user, creates a throwaway workspace/project/entity/artifact/graph, then times N=20 calls per operation and prints median + p95 + target + pass/fail. It is a local benchmark tool, not a CI gate. Run it once here against the built API + dev DB, record real numbers in the handoff doc. Label: local machine, SQLite, test provider. AI generate latency measured and reported separately, excluded from targets.
  - If the run hits the environment limit (time), fallback: time the same operations with a small node script against the test app via supertest? That duplicates test setup. Prefer the fetch script; run API in background, run script, stop API. Kill stale listeners first.
  - Targets are pass/fail printed per operation. A miss is reported as a miss with the number. No threshold edits to make it pass.
- Handoff docs in new folder `docs/09-stage2-handoff/`:
  1. `01-architecture.md` — layer diagram in text/mermaid, module map, request flow, what was NOT built (studios, integrations, live AI).
  2. `02-database-schema.md` — every model, purpose, key fields, indexes, relations. Source: schema.prisma (19 models).
  3. `03-product-brain-contracts.md` — 13 entity types, payload rules, status/version rules, source rules. Source: shared/product-brain.ts.
  4. `04-agent-runtime.md` — modes ASK/PLAN/AGENT, run states, step limits, caller-supplied steps honesty (no tool-calling model), sandbox rules, staged→approval flow.
  5. `05-tool-permission-matrix.md` — table from tools.service.ts TOOL_PERMISSIONS + forbidden set + mode rules + human roles.
  6. `06-event-contracts.md` — 8 event types, envelope fields, outbox states, only artifact.created/updated wired, at-least-once + idempotent consumers.
  7. `07-api-reference.md` — route table by controller (from grep), error shape, auth rules, Swagger at /api/docs.
  8. `08-validation-results.md` — integration test results, security matrix (each check → test name → result), reliability matrix with honest not-tested items, perf table with measured numbers vs targets.
  9. `09-known-limitations.md` — SQLite not PostgreSQL, no Docker/Redis live run, no real AI key/model tool-calling, no audit read route, no semantic search, body-limit gap in main.ts, package names still @onesource, docs still say OneSource in old packs, web panels minimal, staged predates approvals guard.
  10. `10-stage3-readiness.md` — what Stage 3 gets (engines ready list), entry order from locked plan (IDE workspace first), blockers/decisions needed (PostgreSQL switch? real AI key? object storage?), recommended first vertical slice.
- Tracker: add 2.12 row. Stage 2 marked complete in tracker overview line if present; check file before editing.
- No web changes in 2.12 except none needed. No new endpoints. No commit unless asked. Do not start Stage 3.

## Acceptance gate

StudyLoop test passes end to end in one run. Security checks pass inside tests. Reliability items either proven or honestly listed as not live-tested (Redis/Docker/process restart). Perf numbers measured locally and printed against targets, misses reported as misses. Handoff pack written. Stage 2 complete only with the full workflow green.
