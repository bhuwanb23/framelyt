# Subphase 2.9: Relationship and Dependency Engine

User text received Dec 14, 2026. Goal: connect product information into a navigable graph.

## Scope as sent

- Types: SUPPORTED_BY, DERIVED_FROM, DEPENDS_ON, IMPLEMENTS, BLOCKS, RELATES_TO, MEASURES, SUPERSEDES, REFERENCES.
- Model: source, target, type, creator, timestamp, verification status, optional explanation.
- Operations: create, remove, incoming, outgoing, traverse, cycle detection.
- Validation: workspace isolation, valid references, allowed combinations, duplicate prevention, deletion behavior.
- Test graph: Feedback (SOURCE) -> Insight -> Requirement -> Task -> Milestone. Acceptance: trace a task to its requirement and supporting evidence.

## Build decisions (this repo)

- SQLite stays (user decision). One `relationships` table with both entity ids. Graph walks in code (BFS), depth capped at 10.
- Allowed combinations enforced in code by a small rule table (source type -> allowed types -> allowed target types). Self-links rejected. Archived targets rejected. Cross-workspace or cross-project links: 404 (isolation hides existence).
- Cycle rule: DEPENDS_ON, BLOCKS, DERIVED_FROM, IMPLEMENTS, SUPERSEDES must stay acyclic. A create that would close a cycle returns 409. RELATES_TO and REFERENCES may cycle.
- Duplicates: same source+target+type returns 409. Reverse duplicates checked for symmetric types (RELATES_TO).
- Deletion: hard delete of a relationship row only (DELETE endpoint, member+). Archiving an entity does not delete links; traversal skips ARCHIVED nodes by default.
- Trace endpoint: GET /entities/:id/trace returns upstream chain (who supports, derives, implements, depends) with types, so a task traces to requirement -> insight -> source evidence.
- API: POST /entities/:id/relationships, DELETE /relationships/:id, GET /entities/:id/relationships/incoming, GET /entities/:id/relationships/outgoing, GET /entities/:id/dependencies (transitive DEPENDS_ON), GET /entities/:id/trace.
- Verification status on a relationship: UNVERIFIED default. SUPPORTED requires an explanation (same spirit as source refs: no claim without a note). Keep simple: SUPPORTED needs explanation text.
- Audit rows: relationship.created, relationship.removed.

## Acceptance gate

A task can be traced to its requirement and supporting evidence through the graph.
