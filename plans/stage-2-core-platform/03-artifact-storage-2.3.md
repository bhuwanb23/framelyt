# Subphase 2.3: Artifact Storage and Versioning

User text received Dec 14, 2026. Goal: one versioned store for future documents, diagrams, roadmaps, presentations.

## Scope as sent

- Categories: DOCUMENT, DIAGRAM, CANVAS, ROADMAP, PRESENTATION, REPORT, DATASET. Storage categories only, not editors.
- Metadata: id, project id, type, title, content format, current version, creator, last editor, timestamps, lifecycle status.
- Storage: PostgreSQL metadata, JSONB for small artifacts, object storage for large files. MinIO suggested for local.
- Versioning: immutable revisions, current revision pointer, comparison foundation, restoration, optimistic concurrency.
- APIs: POST/GET /projects/:id/artifacts, GET/PATCH /artifacts/:id, GET /artifacts/:id/versions, POST /artifacts/:id/restore.
- Tests: create, edit, old version, restore, stale write rejection, cross-project denial.

## Build decisions (this repo)

- SQLite stays (Phase 1.5). No Postgres or MinIO server here. That matches 2.1 and 2.2.
- `ArtifactStore` interface with a local database implementation. Small content (text or JSON, max 256 KB) lives in the revision row. Large content later goes behind the same interface to object storage. No editor is built in 2.3.
- Two tables: `artifacts` (metadata + current pointer) and `artifact_revisions` (immutable copies). A restore copies an old revision into a new revision. History is never overwritten.
- Content formats: TEXT (default), JSON, MARKDOWN.
- Status: DRAFT (default), ACTIVE, ARCHIVED. PATCH cannot set ARCHIVED (no endpoint sent for it; restore only moves the pointer).
- Access goes through the project (2.1 authorization). Viewer reads. Member and up writes. Archived project rejects writes with 409.
- PATCH needs expectedVersion. Mismatch returns 409. Each edit makes a new revision.
- GET /artifacts/:id returns current content. GET /artifacts/:id/versions lists revisions with content. GET /artifacts/:id/versions/:version returns one old revision.
- POST /artifacts/:id/restore {version, expectedVersion} copies that revision forward as the new current revision. Title edits do not make a revision.
- UI: small Artifacts panel in the shell Overview, next to Product Brain. Pick a project, create, list, show current version.
- Audit rows for create, edit, restore.

## Acceptance gate

A document-like artifact can be created, edited, versioned, and restored without corrupting history.
