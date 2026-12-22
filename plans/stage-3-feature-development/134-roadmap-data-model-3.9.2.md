# Stage 3.9.2 — Roadmap Data Model: Structured Planning Entities (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.9.md` (subphase 3.9.2). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one deliberate deviation: §6 lists `dependencyIds` and `requirementIds` on the item interface, but also says "normalized relationships" — so dependencies/links are Relationship rows (the normalized form) and the DTO fields are derived read views, joined at read time in the service (DEPENDS_ON outgoing targets in Wave A; full dependency intelligence in Wave D). Persisting both would invite drift between two copies of the same edge.

## 2. Design

- **Payloads (strict, backward-compatible):** `roadmapPayloadSchema` (description, planningHorizon QUARTER/HALF_YEAR/YEAR/CUSTOM, ownerId, templateKey) and `roadmapItemPayloadSchema` (roadmapId required, itemType required, parentId, planningStatus PROPOSED/PLANNED/IN_PROGRESS/BLOCKED/COMPLETED/CANCELLED, priority number, start/end dates, estimateValue + estimateUnit enum HOURS/PERSON_DAYS/DAYS, ownerId, description, nowNextLater, targetDate/committedDate/dateConfidence/dateApproved for milestones/releases, readinessCriteria). All new fields optional; existing types untouched.
- **Lifecycle:** planning status lives in payload (entity status only mirrors DRAFT/ACTIVE/ARCHIVED via `itemStatusToEntityStatus`: CANCELLED→ARCHIVED, COMPLETED→ACTIVE, else DRAFT) — same pattern as requirements lifecycle.
- **Dedicated tables (hand-written migration `20261221150000_stage39_roadmaps_foundation`):** `roadmap_revisions` (immutable snapshots, unique(entityId, version), mirroring `RequirementRevision`), `capacity_plans` + `capacity_entries` (dated AVAILABILITY/ALLOCATION/HOLIDAY/COMMITMENT rows with explicit units — consumed in Wave E). Back-relations added on Project/ProductEntity.
- **Hierarchy integrity:** parent must be a ROADMAP_ITEM in the same roadmap; ancestor walk rejects cycles with 400 (copied from requirements pattern). Entities can be created/revised/linked/retrieved independent of any visual representation — acceptance gate.

## 3. Tests and gate

| Gate                                                                           | Result       |
| ------------------------------------------------------------------------------ | ------------ |
| Migration applies cleanly on the canonical dev DB (`prisma migrate deploy`)    | pass         |
| E2E `roadmap-workspace.spec.ts` (create/revise/link/retrieve through API + UI) | pass         |
| `turbo run typecheck`                                                          | pass (21/21) |

## 4. Honest deferrals

`Scenario`/`RoadmapBaseline` tables are deferred with their subphases (3.9.13/3.9.18); only DTO/input contracts exist. Capacity entry semantics (period grains, allocation rules) are finalized in Wave E (3.9.11) — Wave A ships the storage shape only.
