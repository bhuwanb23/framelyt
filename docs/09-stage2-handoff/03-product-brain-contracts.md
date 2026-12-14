# Product Brain Contracts

Source: `packages/shared/src/product-brain.ts`. API: `apps/api/src/product-brain/`.

## Entity types (13)

PRODUCT, SOURCE, INSIGHT, OPPORTUNITY, GOAL, REQUIREMENT, FEATURE, DECISION, TASK, MILESTONE, METRIC, ASSUMPTION, RISK.

Each type has a strict payload schema. Unknown fields fail with 400. Missing required fields fail with 400. Examples from tests: REQUIREMENT needs `statement`; METRIC needs `metricName` and `definition`.

## Lifecycle

- Create: status defaults to DRAFT. Create cannot start ARCHIVED. Version starts at 1.
- Update: PATCH needs `expectedVersion`. Mismatch gives 409. Every successful write grows version by 1.
- Archive: sets ARCHIVED. Archived entities reject edits with 409.
- Restore: only from ARCHIVED. Restore on a live entity gives 400.
- Archived project rejects entity writes with 409.

## Sources (evidence)

- Table `source_references`. `sourceId` is optional, must point to a SOURCE entity in the same project.
- `verificationStatus`: SUPPORTED, UNVERIFIED, CONTRADICTED, STALE.
- Core rule: SUPPORTED requires a non-empty `excerpt`. A link alone never proves support. Violation gives 400.
- Routes: list, add, patch a source reference on an entity.

## Access

- All reads go through project access (workspace membership). Outsider gets 404. Viewer reads only. Member and up write.
- Routes: `POST/GET /projects/:projectId/entities`, `GET/PATCH /entities/:id`, `POST /entities/:id/archive|restore`, `GET/POST /entities/:id/sources`, `PATCH /entities/:id/sources/:sourceRefId`.

## Change records (2.10 link)

Entity update, archive, and restore write a change record after the versioned write succeeds. Diffs cover title, status, and `payload.*` paths. Empty diff (no-op write) writes no record. Optional `reason` on update is stored on the record.
