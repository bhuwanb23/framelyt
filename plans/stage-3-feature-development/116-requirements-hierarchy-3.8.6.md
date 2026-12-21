# Stage 3.8.6 — Requirements Hierarchy (Implementation Plan)

Status: Implemented against §10 of `docs/plans/stage_3.8.md` (subphase 3.8.6). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, including its key rule: hierarchy (containment) stays separate from dependencies (cross-links). The implementation honors it literally — `parentId` in the payload for containment, `Relationship` rows reserved for Wave C dependencies — so neither mechanism pollutes the other.

## 2. Design

- **Model:** `parentId` (nullable, payload). Create/update validate the parent is a REQUIREMENT in the same project and walk the ancestor chain (≤50) rejecting self-parenting and cycles with 400. Orphans (parent since archived/deleted) surface as roots rather than vanishing.
- **API:** `GET /projects/:id/requirements/hierarchy` returns nested `RequirementHierarchyNode[]` built from the flat list (archived excluded, cycle leftovers promoted to roots so every requirement stays reachable).
- **UI:** hierarchy panel in the workbench renders the nested tree (key + title + lifecycle, selected highlighted, click-to-select); re-parenting happens in the editor's parent select (3.8.7) with server validation.

## 3. Tests and gate

| Gate                                                                                                   | Result |
| ------------------------------------------------------------------------------------------------------ | ------ |
| E2E `requirements-capture.spec.ts` (parent REQ-003 under REQ-002 → hierarchy renders + API tree nests) | pass   |
| Cycle guard API check in-spec (parent under own child → 400)                                           | pass   |

## 4. Honest deferrals

No drag-and-drop reorganization (parent select in the editor covers the operation; DnD is a 3.8.20 advanced-UX item). Area/Feature/Epic/Story are presentation levels conveyed by nesting + `reqType`, not distinct entity types — the blueprint recommends the hierarchy but does not mandate typed levels, and typed levels would fight the single REQUIREMENT canonical type.
