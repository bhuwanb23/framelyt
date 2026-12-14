# Subphase 2.8: Product Event System

User text received Dec 14, 2026. Goal: reliable communication between modules.

## Scope as sent

- Events: workspace.created, project.created, product_entity.created, product_entity.updated, artifact.created, artifact.updated, decision.approved, agent.run.completed.
- Envelope: event id, type, workspace id, project id, actor id, timestamp, entity id, entity version, correlation id, payload schema version.
- Transactional outbox. Publisher delivers after commit. No events for failed transactions.
- Consumers: dispatcher, registration, idempotent handlers, retry, failed-event inspection.
- Tests: persistence, retry delivery, duplicate delivery, consumer failure, ordering, rollback.

## Build decisions (this repo)

- SQLite stays (user decision from 1.5). The outbox pattern is identical on SQLite: domain write and outbox row in one transaction.
- Two tables: `outbox_events` (PENDING/DELIVERING/DELIVERED/FAILED, attempts, lastError, seq ordering by createdAt+id) and `consumed_events` (unique consumer+eventId for idempotency).
- `EventsService` in `apps/api/src/events/`. `emit(tx, envelope)` writes the outbox row inside the caller's transaction. Emitted at: workspace create, project create, entity create/update, artifact create/update/restore, agent run completed, staged change approved (decision.approved).
- Dispatcher: `dispatchPending(limit)` called by a Nest interval in the API (every 5 s) and directly in tests. Handlers registered via `registerHandler(consumerName, eventType, fn)`. At-least-once delivery + idempotency = exactly-once in effect.
- Retry: max 3 attempts with backoff recorded; after max, state FAILED and visible in `GET /events/failed` (owner/admin of the event workspace? Keep simple: signed-in member of the project sees its events; failed list needs workspace membership. For 2.8, inspection endpoints: GET /projects/:id/events (member), GET /events/failed?workspaceId= (member). Outsider 404.)
- One built-in consumer proves the flow: `audit-projection` records delivered events into `consumed_events` and an in-memory counter exposed in diagnostics. Duplicate delivery test calls the handler twice; the second is skipped by the consumed check.
- Ordering: dispatcher processes in createdAt order per batch. Test asserts artifact.created before artifact.updated order in the outbox.
- Rollback proof: a test transaction that creates an artifact row and an outbox row then throws leaves neither. Tested directly with Prisma in the API test.
- No external broker. No fake delivery claims.

## Acceptance gate

An artifact update generates a durable event that is processed exactly once in effect, even if delivery is retried.
