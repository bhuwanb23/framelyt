# Stage 3.9.9 — Dependency Intelligence (Implementation Plan)

Status: Implemented against §13 of `docs/plans/stage_3.9.md` (subphase 3.9.9). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one simplification worth stating: the blueprint's DEPENDS_ON/BLOCKS duality is stored as a single canonical direction (`source depends on target`) and inverted at the service boundary for BLOCKS input — one edge representation, no dual-write drift. Cycle rejection reuses the requirements DFS (`dependsReachable`) verbatim in spirit; analysis is computed in-memory over the roadmap's edges (≤1000 items, ≤2000 edges) rather than with recursive SQL.

## 2. Design

- **Shared contracts** (`roadmaps/dependencies.ts`): create input {targetId, direction}, DTO (stored direction + titles), analysis {hasCycle, criticalPath, blockers[], items[{upstream, downstream}]}.
- **Service** (`roadmaps-dependencies.service.ts`): member-gated writes; target must be a ROADMAP_ITEM in the same project (404) and same roadmap (400); self-dependency 400; cycle → 400 via DFS reachability from dependency to dependent; duplicate edge → 409; audit `roadmap.dependency.changed`.
- **Analysis** (`GET roadmaps/:id/dependency-analysis`): three-color DFS cycle detection; transitive upstream/downstream closures per item; blockers = IN_PROGRESS/BLOCKED items whose direct dependencies are not COMPLETED; critical path = max-weight DEPENDS_ON chain by summed `estimateValue` (missing = 0), ordered deepest dependent → root dependency, cycle-safe (back-edges weigh 0; `hasCycle` reports the truth).
- **UI** (`roadmaps-dependencies-panel.tsx`): direction + same-roadmap target pickers, edge list with remove, analysis readout (critical path titles, blockers, cycle warning).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                               | Result |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-dependencies.spec.ts` (chain Alpha←Beta←Gamma; cycle 400; self 400; cross-roadmap 400; criticalPath `[Gamma, Beta, Alpha]`; blocker Gamma←Beta after IN_PROGRESS patch; upstream/downstream closures; UI add/remove + panel readouts) | pass   |
| Typecheck 21/21; API + web builds                                                                                                                                                                                                                  | pass   |

## 4. Honest deferrals

Critical-path weights treat missing estimates as 0 (estimate-free chains rank by length only through ties — documented in the shared schema); analysis caps at 1000 project items / 2000 edges (single-roadmap planning scale); no dependency lag/lead or link confidence (3.9.12/3.9.14); BLOCKS edges are not separately queryable (canonical storage by design).
