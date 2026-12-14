# Subphase 2.2: Product Brain Data Model

User text received Dec 14, 2026. Goal: canonical model for product knowledge.

## Scope as sent

- 2.2.1 Entities: Product, Source, Insight, Opportunity, Goal, Requirement, Feature, Decision, Task, Milestone, Metric, Assumption, Risk.
- 2.2.2 Common identity contract: id, workspaceId, projectId, type, title, status, version, createdBy, updatedBy, createdAt, updatedAt. Entity-specific fields use discriminated schemas.
- 2.2.3 Lifecycle: create, read, update, archive, restore, version increment, ownership validation.
- 2.2.4 Source references: source id, location, excerpt, verification status (SUPPORTED, UNVERIFIED, CONTRADICTED, STALE), retrieval timestamp. A reference alone does not prove SUPPORTED.
- 2.2.5 Repository interface for reading and modifying entities.
- 2.2.6 Service: retrieval, filtering, project-scoped queries, version-aware updates, source attachment, validation.
- 2.2.7 Integration: connect to project domain. Test persistence, schema validation, version conflicts, project isolation, source references, invalid transitions.

## Build decisions (this repo)

- SQLite stays. One `product_entities` table holds the common identity. `payloadJson` holds type-specific fields. SQLite has no JSON type and no discriminated tables, so strict Zod schemas per type enforce the shape in code.
- 13 payload schemas, all strict. Example: METRIC requires metricName; REQUIREMENT forbids metricName. Unknown fields fail with 400.
- Status: DRAFT (default), ACTIVE, ARCHIVED for every type in this foundation. Archive sets archivedAt. Restore returns to ACTIVE. Create cannot start ARCHIVED.
- Version starts at 1 and grows on every update, archive, and restore. Updates must send expectedVersion. Mismatch returns 409.
- `source_references` table: entityId, optional sourceId (must name a SOURCE entity in the same project when given), sourceLocation, excerpt, verificationStatus, retrievedAt, createdBy.
- Rule: verificationStatus SUPPORTED requires a non-empty excerpt. A link alone never proves support.
- Access goes through the project (Subphase 2.1 authorization). Viewer reads only. Member and up writes. Archived project rejects writes with 409.
- API: POST/GET /projects/:projectId/entities, GET/PATCH /entities/:id, POST /entities/:id/archive, POST /entities/:id/restore, GET/POST /entities/:id/sources, PATCH /entities/:id/sources/:sourceRefId.
- Repository: `ProductBrainRepository` interface with a Prisma implementation. The service depends on the interface.
- UI: a small Product Brain panel in the workspace shell Overview. Pick a project, create an entity, list entities with status and version.
- Audit rows written for entity create/update/archive/restore and source attach/verify changes.

## Acceptance gate

The system persists and retrieves structured knowledge without losing owner, version, or source data. Tests prove isolation, version conflict, strict schemas, and invalid transitions.
