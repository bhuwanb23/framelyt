# Stage 3.8.2 — Requirements Data Model (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.8.md` (subphase 3.8.2). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with one correction forced by the codebase: the blueprint's sketch puts `status`, `sourceIds`, and `dependencyIds` arrays on the requirement, but the platform's canonical vocabulary (entity `status: DRAFT | ACTIVE | ARCHIVED`, `Relationship` rows, `SourceReference` rows) already covers those concerns better as tables. The payload therefore carries only requirement-owned structured fields; arrays that are relationships stay relationships.

## 2. Design

- **Payload extension** (`requirementPayloadSchema` in `packages/shared/src/product-brain.ts`): all new fields optional and backward-compatible — `key`, `reqType` (BUSINESS/USER/FUNCTIONAL/NONFUNCTIONAL/TECHNICAL_CONSTRAINT/COMPLIANCE/INTEGRATION/DATA), `lifecycle`, `scope` (IN_SCOPE/OUT_OF_SCOPE/CANDIDATE/DEFERRED/UNDER_REVIEW), `parentId`, `rationale`, `businessObjective`, `targetUser`, `ownerId`, `releaseTarget`, `riskLevel`, `verificationMethod`, `openQuestions[]`, `origin` (EXPLICIT/INFERRED/SUGGESTED), `criteriaException`, `acceptanceCriteria[]` (id/format GIVEN_WHEN_THEN|CHECKLIST/text/status/verificationMethod). Existing consumers (3.7.16 conversion creating `{statement, priority}`) validate unchanged — proven by the ideation-integrations spot regression.
- **Stable keys:** `Project.requirementSeq` counter incremented inside the create transaction; keys `REQ-001`… are immutable once assigned (never in update input). The migration backfills legacy REQUIREMENT rows (sequential per project in creation order, lifecycle mapped from entity status, `reqType=FUNCTIONAL`) and syncs counters, so pre-3.8 requirements get stable keys too.
- **History tables** (migration `20261221120000_stage38_requirements_foundation`): `RequirementRevision` (immutable full snapshot per version + actor + change reason, unique (entityId, version)), `RequirementBaseline` + `RequirementBaselineItem` (approved-set snapshots; Wave E), `RequirementReview` (approval history; Wave E). User ids are plain strings (audit-style), FKs cascade from Project/ProductEntity.
- **Hierarchy:** `parentId` in payload (nullable), validated same-project + cycle-checked by ancestor walk server-side; conceptually separate from `Relationship` dependencies per §3.8.6.

## 3. Tests and gate

| Gate                                                                                                  | Result     |
| ----------------------------------------------------------------------------------------------------- | ---------- |
| Migration applies cleanly on existing dev.db (incl. backfill)                                         | pass       |
| API probe: create → `REQ-001`, PATCH lifecycle → 200 version 2                                        | pass       |
| E2E `requirements-workspace.spec.ts` (keys REQ-001/REQ-002, parentId persisted, version-checked save) | pass       |
| Shared tests after extension                                                                          | 74/74 pass |

## 4. Honest deferrals

Bug caught by the E2E during Wave A: the version-checked `updateMany` initially omitted `version: { increment: 1 }`, so the first PATCH 500'd on the revision unique constraint — fixed and probe-verified (recorded here because it shaped the "snapshot per version" invariant: revision version always equals the entity version it snapshots). Key counter is per-project (not per-workspace) by design; `REQ-1000` formatting widens naturally past 999.
