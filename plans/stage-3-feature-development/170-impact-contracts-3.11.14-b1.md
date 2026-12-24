# 170 — Impact contracts + pure traversal engine (3.11.14 Wave B1)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §18 (3.11.14). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.14 B1 row).
MCP evidence: Serena `get_symbols_overview` on `relationships.service.ts` (RULES/ACYCLIC_TYPES/SYMMETRIC_TYPES constants, service class) + `find_symbol` on `RelationshipDto` before designing engine input shape. Headroom: graph-dump class already proven noop (plan 168) — bounded reads used.

## 1. Verdict

✅ GO. Pure engine shipped; persistence + analyze endpoint land in Wave B2.

## 2. Design

`packages/shared/src/decisions/impact.ts` (barrel-exported; names suffixed `*AnalysisReport*` to avoid colliding with the frozen CR `impactReportSchema` in `changes.ts`):

- Levels: DIRECT (depth 1), INDIRECT (depth ≥2), CONFIRMED (change-operation target or SUPPORTED-verified path), POTENTIAL (semantic/AI edge layer), UNRESOLVED (entity metadata unavailable).
- `traverseImpact({roots, edges, potentialEdges?, confirmedIds?, entityInfo?, maxDepth?})`: bidirectional adjacency, cycle-safe BFS (`seen` set), depth cap (default 4, clamp 1–10) with `truncated` flag + frontier detection, conflict extraction for EXCLUDES/CONSTRAINS/BLOCKS edges, unknowns list, stated assumptions (reachability ≠ required modification — blueprint §18 distinction).
- Report/node/conflict schemas frozen for B2 persistence (`impactAnalysisReportSchema`); analysis-state enum NOT_ANALYZED/ANALYZED/STALE.

## 3. Tests / gate

| Gate         | Result                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared build | pass (after TS2308 rename fix)                                                                                                                          |
| Shared units | 90/90 (84 prior + 6 impact fixtures: direct/indirect, confirmed upgrade, operation-target confirm, potential layering, cycle+cap, conflicts/unresolved) |

## 4. Deferrals

- `POST /change-requests/:id/analyze` persistence, frozen `impactAssessment` write, AI POTENTIAL pass, UI grouping → Wave B2.
