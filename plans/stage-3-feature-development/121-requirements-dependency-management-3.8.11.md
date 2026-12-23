# Stage 3.8.11 — Dependency Management (Implementation Plan)

Status: Implemented against §15 of `docs/plans/stage_3.8.md` (subphase 3.8.11). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound and intentionally boring: dependencies reuse the existing `Relationship` engine (sourceId/targetId/type, unique per triple) — no parallel relationship system, exactly as the plan's hybrid-storage decision requires. Parent-child containment (3.8.6, payload `parentId`) stays conceptually separate from dependency semantics; the UI keeps them in different panels for that reason.

## 2. Design

- **Types:** DEPENDS_ON / BLOCKS / RELATES_TO / CONFLICTS_WITH / REFINES / SUPERSEDES / IMPLEMENTS (shared zod enum; stored as the Relationship type string).
- **Add:** member role; target must be a same-project REQUIREMENT; self-links rejected (400); DEPENDS_ON cycles rejected before insert via DFS over existing DEPENDS_ON edges (400 "would create a dependency cycle"); duplicate triple surfaces as 400, not 500. Audit `requirement.dependency.changed`.
- **Read:** outgoing + incoming lists as view items with the counterpart's full RequirementDto (key/title/lifecycle visible without a second fetch).
- **Remove:** source-owner write access; DELETE returns the updated view.
- **UI:** dependencies panel (add form: requirement select, type select, explanation; Outgoing/Incoming sections with per-edge Remove). Blocker surfacing = incoming BLOCKS edges render in the same list with their type; the dedicated blocker dashboard belongs with prioritization signals (Wave D).

## 3. Tests and gate

| Gate                                                                                                                                 | Result |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| MiMo probe (add DEPENDS_ON 201; cycle attempt 400; outgoing list shows edge)                                                         | pass   |
| E2E `requirements-intelligence.spec.ts` (UI add → `DEPENDS_ON → REQ-001`; reverse cycle → alert "Could not add"; remove → edge gone) | pass   |

## 4. Honest deferrals

Traversal is list-based (direct edges both directions); transitive closure/graph visualization is deferred — the traceability matrix (3.8.12) and impact analysis (Wave E) read the same edges for their views. Cycle detection covers DEPENDS_ON only; other types (RELATES_TO etc.) may legitimately form cycles.
