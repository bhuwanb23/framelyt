# Stage 3 Readiness Report

Stage 2 gate status: full StudyLoop workflow passes in one test. Security checks pass inside the suite. Reliability items that need Redis, Docker, or a database server process are listed as not live-tested in `08-validation-results.md`. Stage 3 may start on the engines; it must not claim the deferred proofs.

## Ready to build on

- Auth, workspace roles, project lifecycle, deny-by-default authorization (2.1).
- Product Brain with 13 entity types, strict payloads, source evidence rules (2.2).
- Versioned artifacts with immutable revisions and restore-copies-forward (2.3).
- Knowledge ingest + keyword search with source references (2.4).
- AI context assembly with budgets, injection flags, masking (2.5).
- Agent runtime, tool registry, sandbox staging (2.6, 2.7).
- Outbox events with idempotent consumption (2.8, artifact events wired).
- Relationship graph with trace and cycle rules (2.9).
- Change records, diff engine, impact analysis with `certain:false` (2.10).
- Approval workflow with owner/admin decisions and audit rows (2.11).
- Shared Zod contracts for every layer. Web shell panels call real APIs.

## Locked Stage 3 order (from development plan)

1. IDE workspace, 2. AI Chat Ask/Plan/Agent, 3. Product Brain UI, 4. Document Studio, 5. Research Agent, 6. AI Canvas, 7. Ideation Studio, 8. Roadmap, 9. Requirements, 10. Tasks, 11. Decision Intelligence, 12. Product Impact Graph, 13. Presentations, 14. Analytics, 15. Collaboration, 16. External integrations.

First milestone stays the vertical slice: raw idea to agent research/develop to connected artifacts to change requirement to safe update of affected work.

## Decisions needed before or during early Stage 3

- Real AI provider key and model tool-calling design. Stage 3 chat/agent features need it. Keep the test adapter for tests.
- PostgreSQL switch: yes or no, and when. SQLite slows multi-user and large-graph work. The schema uses text JSON that ports cleanly, but migration work is real.
- Object storage trigger: when artifact content outgrows revision rows. The ArtifactStore interface is the seam.
- Audit read route and admin history UI: small, closes the 2.12 "inspect audit history" gap honestly.
- Redis/Docker live proof: run compose once on a machine with Docker. Then job restart behavior can be claimed.

## Entry criteria met

- [x] Full workflow passes end to end (StudyLoop test).
- [x] Critical security checks pass in tests (isolation, roles, agent sandbox, approval policy, injection flags, secret scan).
- [x] Data integrity checks pass (stale writes, rollback, immutable versions, duplicate events).
- [x] Performance baseline measured locally against targets.
- [ ] Redis, Docker, worker restart, database restart: not live-tested. Recorded, not hidden.

## Suggested first Stage 3 slice

IDE workspace polish on the existing shell: real navigation between panels, one project context everywhere, approvals panel visually checked, audit history route added. Then AI Chat Ask wired to the 2.5 context engine with a real provider behind a key. No new studios until the shell and chat prove the loop.
