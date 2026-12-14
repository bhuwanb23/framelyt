# Subphase 2.10: Change Tracking and Diff Engine

User text received. Goal: detect changes and identify their potential consequences.

## Scope as sent

- 2.10.1 Change records: entity id, previous version, new version, changed fields, actor, timestamp, reason if supplied.
- 2.10.2 Diff engine: structured JSON differences, text differences, entity property changes, relationship changes.
- 2.10.3 Impact analysis: on entity change, find changed fields, connected entities, relationships, potentially affected objects, produce an impact report.
- 2.10.4 Impact classification: direct dependency, indirect dependency, referenced content, potential conflict, requires review. Inferred impacts must not be presented as guaranteed facts.
- 2.10.5 Tests: requirement updates, artifact diffs, relationship changes, impact traversal, stale-version conflicts, false-positive handling.
- Acceptance: changing a requirement produces a correct diff and identifies directly connected tasks and artifacts.

## Build decisions (this repo)

- SQLite stays (user decision from 1.5). One new table: `change_records`.
- Subjects: `ENTITY`, `ARTIFACT`, `RELATIONSHIP`. One row per write: subject id, project id, version from/to (null for relationship create/remove), structured field diffs as JSON text, text diff summary for artifact content, actor, optional reason, timestamp.
- Field diffs: `{ path, before, after }` entries. Entity diffs cover title, status, and each payload field by dotted path (e.g. `payload.statement`). Value truncation for safety (max 500 chars per value, full old/new text for artifacts captured in a bounded line-diff result).
- Text diff: line-based LCS diff for artifact content (added/removed lines with counts). Pure function in the change module; no diff library, no new dependency.
- JSON diff: recursive key compare for payload objects; array values compared whole (element-wise diff is out of scope).
- Recording points: Product Brain entity update/archive/restore, artifact content edit and restore, relationship create and remove. Records are written inside the same service method, after the versioned write succeeds. If the diff is empty (no-op write) no record is written; the endpoint still returns 200. False-positive rule: unchanged fields never appear; title/status-only artifact edits still record a record with header field diffs and content equal.
- Optional reason: `reason` added to update entity, update artifact, create/remove relationship bodies (optional trimmed string, max 500). Existing clients unaffected: field is optional.
- Impact analysis (read-only, on demand): `POST /entities/:id/impact` with optional `maxDepth` (default 3, max 10). Walks relationships in both directions using the 2.9 graph, skips ARCHIVED nodes. Classification per found entity:
  - depth 1 and edge type in DEPENDS_ON, BLOCKS, IMPLEMENTS, SUPERSEDES, DERIVED_FROM or SUPPORTED_BY → `DIRECT_DEPENDENCY` (DIRECT for depth 1).
  - depth 2 or more with dependency-like edges → `INDIRECT_DEPENDENCY`.
  - edge type REFERENCES or RELATES_TO at any depth → `REFERENCED_CONTENT`.
  - `POTENTIAL_CONFLICT` when a changed entity has a relationship back to a CONTRADICTED verification status... simpler deterministic rule: entity is POTENTIAL_CONFLICT when any relationship connecting it has verificationStatus CONTRADICTED, or when the changed entity title/statement shares no mention... Keep it deterministic and explainable: POTENTIAL_CONFLICT = connected entity whose link says CONTRADICTED. REQUIRES_REVIEW = connected entity at depth >= 2 reachable only through a REFERENCED edge, or an artifact mentioning the changed entity by id or title.
    Every item carries `certain: false` and a plain reason line. The API response states results are inferred, not guaranteed.
- Artifacts have no entity link in the current schema. Impact includes an artifact only when its current content contains the changed entity id or title (case-insensitive). This is documented in the report as a text match, never as a proven link. This satisfies the acceptance gate test where the artifact text names the requirement.
- History endpoints: `GET /projects/:id/changes` (newest first, limit 100), `GET /entities/:id/changes`, `GET /artifacts/:id/changes`.
- Diff endpoint: `GET /projects/:id/diffs` is not needed; old/new values live in the change record. Artifact version-to-version diff: `GET /artifacts/:id/diff?from=1&to=2` computes a text diff on demand from immutable revisions.
- Stale-version conflicts already return 409 in 2.2/2.3; a failed write writes no change record. Test covers this.
- Audit rows stay as they are. Change records are the richer history.

## Acceptance gate

Changing a requirement produces a correct diff and identifies its directly connected tasks and artifacts.
