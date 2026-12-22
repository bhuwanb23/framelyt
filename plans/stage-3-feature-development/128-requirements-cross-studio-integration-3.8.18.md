# Stage 3.8.18 — Cross-Studio Integration (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.8.md` (subphase 3.8.18). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and mostly already true — with one real gap found by inspection. Research/capture provenance (Wave B) stamps `SourceReference` rows on created requirements, canvas `LINK_ENTITY` operations already accept `REQUIREMENT` as an entity type (3.6), and documents reference entities generically. But the 3.7.16 concept→requirement conversion stamped provenance **only on the concept side** (`Concept.evidence` ENTITY refs); the requirement itself carried no back-link, so "remains traceable to that concept" held in one direction only. This subphase closes that gap and publishes the stable Roadmap/Task read contract the blueprint asks for now (full Roadmap/Task UIs belong to their own stages).

## 2. Design

- **Conversion back-link:** `conversion.service.ts` REQUIREMENTS apply now also writes a `SourceReference` per created requirement (`sourceLocation: "Ideation concept: <title>"`, excerpt from the concept's value proposition/solution, `SUPPORTED` when an excerpt exists). It surfaces automatically in the Wave C traceability evidence list, impact previews, and Wave F exports — no parallel provenance system.
- **Integration read contract:** `GET /projects/:projectId/requirements/integration` returns `requirementIntegrationListSchema` (`packages/shared/src/requirements/export.ts`): per requirement — stable key, title, lifecycle, scope, priority, version, parent id/key, DEPENDS_ON+BLOCKS dependency keys and dependent keys, criteria/evidence counts, source locations, updatedAt. Read access (viewer OK), outsider 404, deterministic key order, response re-validated against the schema server-side.
- **Diagrams/documents:** no new link machinery — canvas elements/connectors already carry `productEntityId` with `REQUIREMENT` in the entity-type enum, and Wave F handoff documents embed live `reference` blocks to canonical requirements (3.8.19).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                   | Result                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Fake-provider probe `req-wavef-probe.mjs` (idea→concept→convert REQUIREMENTS ✓; created requirement's evidence contains `Ideation concept: One-tap booking` ✓; integration list: REQ-001 dependencyKeys=[REQ-002], REQ-002 dependentKeys=[REQ-001], evidenceCount=1 ✓) | pass (33/33 overall probe) |
| E2E `requirements-export.spec.ts` (integration contract both directions via API)                                                                                                                                                                                       | pass                       |
| Spot regression `ideation-integrations.spec.ts` (convert flows unaffected by the stamp)                                                                                                                                                                                | pass                       |
| Requirements regression (7 specs) + `turbo run typecheck`                                                                                                                                                                                                              | pass (7/7; 21/21)          |

## 4. Honest deferrals

No Roadmap Studio or Task Management UI (blueprint boundary — stable contracts only; the ROADMAP artifact conversion from 3.7 already exists as a candidate list). The concept link is a `SourceReference` with a location label, not a FK — `Concept` is not a Product Brain entity, so a typed relationship edge cannot point at it without a parallel model; if Ideation ever promotes concepts into ProductEntity, the stamp upgrades cleanly. Research-finding→requirement refs row linkage on the finding side is unchanged (capture already links requirement→source).
