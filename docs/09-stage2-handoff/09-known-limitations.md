# Known Limitations at Stage 2 End

Read this before Stage 3 claims. Dec 14, 2026.

## Data and infra

- SQLite, not PostgreSQL. User decision from Phase 1.5. No FTS5, no pgvector, no object storage. Content lives in revision rows, capped in code.
- No live Docker run. Dockerfile and compose.yaml exist. No Docker on this machine.
- No live Redis run. BullMQ path is coded. Local runs use the in-process queue fallback. Jobs, restarts, and Redis recovery are not proven.
- CI workflow exists at `.github/workflows/ci.yml`. It has not run on GitHub. Branch protection is not set.

## AI and agents

- No paid AI key. Real provider calls are not tested. Default provider is the deterministic test adapter.
- No model tool-calling. Agent steps are caller-supplied and validated. Never claim the model plans or calls tools by itself in Stage 2.
- No semantic or hybrid search. Keyword search only. Semantic mode returns 400.
- Prompt injection defense (2.5) is flags, fencing, and masking. It is not a security proof for live model use.

## Product surface

- Web panels are real but minimal. The approvals review panel compiles and calls real APIs. It was not visually checked in Stage 2. Browser E2E covers one smoke flow only (register, workspace, project, shell, sign out).
- No audit read route. Audit rows are written by services but readable only in the database. The StudyLoop flow verifies history through changes, events, versions, and approval/staged states.
- Only `artifact.created` and `artifact.updated` events are emitted. Six other event types are defined only.
- Impact analysis matches artifacts by entity id or title text in current content. That is a text mention, never a proven link. The artifact version diff header title/status shows current values on both sides (content diff is correct).

## Code and docs debt

- Package names still use `@onesource/*`. Product name in code and UI is Framelyt. Renaming packages touches every import; deferred.
- Older docs packs still say OneSource. Vision v1.0 pack is the locked master text; code names differ. Update docs only when a pack is touched anyway.
- `BODY_LIMIT` env is read in `apps/api/src/main.ts` but no hard body cap is wired. Do not claim a 1 MB cap.
- Password-reset mail and email-verification senders are config stubs.
- Staged changes created before 2.11 have no approval link. Their approve path fails with a clear message to create a new proposal.
- ApprovalRequest.stagedChangeId is a plain unique field, not a foreign key. Link integrity is enforced in service code.
- OpenAPI-to-typed-client generation was never built. The web client is hand-written against shared schemas.

## Interview proof gap

- No primary PM interviews have run yet. All pain evidence in `docs/` is desk research with labels. Do not quote local users.
