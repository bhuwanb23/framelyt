# Stage 2 Handoff

Stage 1 is complete when the gates below pass. Stage 2 adds core platform layers.

## Ready in Stage 1

- Monorepo, shared contracts, config validation.
- Auth with workspace isolation.
- SQLite database with seed and migrations.
- AI provider interface. Fake test provider is the default.
- Job submit, complete, fail, and retry. BullMQ path is coded.
- Logs with redaction, request IDs, error categories.
- Unit tests, API integration tests, browser smoke test.
- Docker files and CI workflow. Neither ran live here: no Docker on this machine.

## Not done — honest limits

- No live Redis run. BullMQ proof is deferred.
- No live Docker run.
- No real AI key. No real provider call was tested.
- Password reset mail and email verification sender are stubs.
- Browser E2E covers one smoke flow only.

## Stage 2 starts with

1. Workspace and project flows in the UI.
2. Product Brain foundation.
3. Artifact storage.
4. Real AI gateway wiring with a supplied key.
5. Agent tool framework with approval boundary.
