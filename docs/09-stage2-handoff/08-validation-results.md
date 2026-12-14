# Validation Results — Stage 2 Gate (2.12)

Run date: Dec 14, 2026. Machine: local Windows, SQLite, test AI provider. Numbers below are measured, not targets copied as results.

## End-to-end workflow (2.12.1)

One API test, `Phase 2.12: StudyLoop`, runs the full user flow in one project and passes:

1. Workspace + StudyLoop project created. Second user added as member. Outsider kept out.
2. Research notes ingested as TEXT. Keyword search finds the passage.
3. SOURCE, INSIGHT, REQUIREMENT, TASK entities created. Requirement linked to source with SUPPORTED excerpt. Requirement DERIVED_FROM insight. Task IMPLEMENTS requirement.
4. Document artifact "StudyLoop spec" v1 created, naming the requirement.
5. Context built for the requirement. Selected entity present. Injection note flagged. Email masked.
6. AI generate called. Provider is `test` (no paid key on this machine).
7. Agent ASK write attempt fails. Agent edit of ACTIVE artifact fails. AGENT run stages spec v2. Artifact stays v1. Cancel on finished run keeps COMPLETED.
8. Stale artifact patch gives 409 mid-flow. Content and version unchanged. Flow continues.
9. Impact report finds the task as DIRECT_DEPENDENCY and the spec artifact. Every item `certain:false`.
10. Approval reviewed: DRAFT preview, submit, UNDER_REVIEW on open, member approve 403, owner approve applies.
11. Artifact is v2 with proposal content. Two versions kept. Project changes show ARTIFACT and RELATIONSHIP records. Project events show created and updated. Task trace reaches requirement and insight; source link verified on the requirement sources list.

## Security validation (2.12.2)

| Check                           | Proof                                                                                                                 | Result                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Workspace isolation             | Outsider 404 on entities, approvals, changes (2.12 test; also 2.2–2.11 tests)                                         | Pass                        |
| Project authorization           | Viewer read-only, member write, wrong role 403 (2.1, 2.11 tests)                                                      | Pass                        |
| Agent permission enforcement    | ASK write fails, nothing created (2.6, 2.12)                                                                          | Pass                        |
| Protected artifact modification | Agent edit of ACTIVE artifact fails, content unchanged (2.7, 2.12)                                                    | Pass                        |
| Approval restrictions           | Member approve 403. Self-approval restrict 403 then allow applies (2.11)                                              | Pass                        |
| Prompt injection resistance     | Evil note ingested; context flags injection, masks email, fences evidence (2.5, 2.12)                                 | Pass, within 2.5 rules only |
| Secret handling                 | Diagnostics hides secret values. Secret scan script passes on source files. No key in repo config except placeholders | Pass                        |

Limit: injection defense is pattern flags plus masking in context assembly. It is not a guarantee against all prompt attacks. No model call runs on untrusted text in Stage 2 because the test provider is fake.

## Reliability validation (2.12.3)

| Item                        | Proof                                                                                                                                                     | Result                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Database restart            | No live test. SQLite has no server process. Equivalent proof: migrated test DB runs the full suite; transaction rollback leaves no partial row (2.8 test) | Not live-tested. Deferred to Docker/PostgreSQL                 |
| Redis restart               | No Redis on this machine. BullMQ code path exists. Local runs use the in-process fallback with a clear log                                                | Not live-tested                                                |
| Worker restart              | Worker app exists and idles without Redis. No restart drill run                                                                                           | Not live-tested                                                |
| Agent cancellation          | Cancel flag checked before each step. Cancel on finished run keeps COMPLETED (2.6, 2.12 tests)                                                            | Pass for finished-run rule. Mid-run cancel timing not stressed |
| Duplicate event delivery    | Second dispatch attempts 0. Consumed-event unique key blocks repeats (2.8 test)                                                                           | Pass                                                           |
| Failed job retries          | Diagnostic fail job attempts 3 then FAILED (standard suite)                                                                                               | Pass in-process. BullMQ retry not live-proven                  |
| Concurrent artifact updates | Stale patch 409, no record, no change (2.3, 2.10, 2.11, 2.12 tests)                                                                                       | Pass                                                           |
| Partial workflow failures   | Mid-flow 409 leaves data unchanged; flow continues and completes (2.12 test). Failed approval application stays APPROVED with audit row (2.11 test)       | Pass                                                           |

## Performance baseline (2.12.4)

Script: `scripts/perf-baseline.mjs`. Run Dec 14, 2026 against the built API on `localhost:4000`, local SQLite dev DB, N=20 per operation. Targets are baselines, not guarantees.

| Operation                                   | Median   | p95      | Target       | Result                                                                     |
| ------------------------------------------- | -------- | -------- | ------------ | -------------------------------------------------------------------------- |
| Workspace retrieval                         | 4.9 ms   | 7.3 ms   | < 300 ms     | Pass                                                                       |
| Entity retrieval                            | 4.0 ms   | 5.2 ms   | < 300 ms     | Pass                                                                       |
| Artifact metadata retrieval                 | 4.9 ms   | 6.3 ms   | < 300 ms     | Pass                                                                       |
| Relationship traversal (trace, small graph) | 5.7 ms   | 8.3 ms   | < 500 ms     | Pass                                                                       |
| Knowledge retrieval (keyword search)        | 4.6 ms   | 6.0 ms   | < 1000 ms    | Pass                                                                       |
| Change impact analysis (small graph)        | 7.3 ms   | 9.1 ms   | < 1000 ms    | Pass                                                                       |
| Agent tool dispatch (ASK read)              | 109.1 ms | 137.0 ms | < 500 ms     | Pass                                                                       |
| AI generate (test provider)                 | 4.3 ms   | 6.3 ms   | measure only | Measured separately. Fake provider speed proves nothing about a real model |

Re-run: start the API, then `node scripts/perf-baseline.mjs`. Larger graphs, bigger artifacts, and a real AI provider will change these numbers.

## Suite results at gate time

- Build, typecheck, lint: see tracker row for 2.12 (values recorded after the final gate run).
- API tests: 22 passed (20 from 2.12 plus 2 final-check tests: audit read, oversize body), including Phase 2.12 StudyLoop.
- Browser smoke (Playwright, system Chrome): 1 passed.
- Full line-by-line check of Sections 17/18: `11-final-stage2-check.md`.
