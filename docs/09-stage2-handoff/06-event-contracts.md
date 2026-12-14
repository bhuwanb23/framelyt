# Event Contracts

Source: `packages/shared/src/events.ts`, `apps/api/src/events/`. Subphase 2.8.

## Event types (8 defined, 2 wired)

Defined: workspace.created, project.created, product_entity.created, product_entity.updated, artifact.created, artifact.updated, decision.approved, agent.run.completed.

Wired in Stage 2: artifact.created and artifact.updated only. The other six types exist in the contract but no producer emits them yet. Do not claim full event coverage.

## Envelope

Every event carries: eventId, type, workspaceId (nullable), projectId (nullable), actorId (nullable), timestamp, entityId (nullable), entityVersion (nullable), correlationId, payloadSchemaVersion = 1, payload object.

## Delivery rules

- Transactional outbox: the domain write and the event row commit in one transaction. A rolled-back write leaves no event (proven in the 2.8 test).
- Dispatcher runs every 5 seconds, plus `POST /events/dispatch` for on-demand runs.
- At-least-once delivery. Consumers record processed events in `consumed_events` with a unique consumer+eventId key, so the effect happens exactly once.
- Max 3 attempts. Then state FAILED. Failed events list and diagnostics are readable by members.
- Duplicate dispatch after delivery attempts 0 new rows (proven in 2.8 test).

## Read routes

- `GET /projects/:id/events` — project outbox, member only.
- `GET /events/failed?workspaceId=` — failed events.
- `GET /events/diagnostics?workspaceId=` — delivered and consumed counts.
- `POST /events/dispatch` — run the dispatcher now.

## Impact link (2.10)

Change impact analysis does not consume events. It walks the relationship graph live and matches artifact text. Impact items always carry `certain: false`. The response note states impacts are inferred, not guaranteed facts.
