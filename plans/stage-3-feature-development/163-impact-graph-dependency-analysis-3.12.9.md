# 163 — Dependency Analysis Engine (Stage 3.12.9)

Follows doc 162. Spec source: `docs/plans/stage_3.12.md` section 14 (from line 524).

## Analyzer (`apps/api/src/graph/graph-analysis.ts`, `GET /projects/:id/graph/analysis`)

Pure, deterministic analysis over the capped project projection (authorized through `projectProjectGraph`, so outsider 404 comes free). No second DB walk: `Changes ImpactService.analyse()` stays the per-entity change-impact walker; this module shares its dependency-type vocabulary (BLOCKS / DEPENDS_ON) and runs over already-authorized DTOs — composing per-entity `analyse()` calls would mean N database walks for whole-project structure.

Findings (kind / rule):

- **BLOCKER_CHAIN** — maximal simple BLOCKS paths of ≥2 edges (step-budgeted DFS, cycle-safe through the visited set). Severity HIGH at ≥3 links.
- **CRITICAL_PATH_CANDIDATE** — maximal DEPENDS_ON paths of ≥2 edges with chain length + transitive dependents metrics. The message states "no scheduling data" verbatim: per the spec acceptance gate, the graph alone cannot conclude delivery criticality, and neither do we.
- **DEPENDENCY_CYCLE** — nodes that reach themselves over BLOCKS+DEPENDS_ON (includes self-loops), one grouped HIGH finding.
- **HIGHLY_CONNECTED** — degree ≥ `GRAPH_HUB_MIN_DEGREE` (5) over all edges; HIGH at ≥10. Bottleneck candidates.
- **ORPHAN** — degree-0 nodes (missing-dependency surface).
- **STALE_LINK** — one finding per STALE-verification edge (mirrors the roadmap impact stale-link shape).
- **COVERAGE_GAP** — REQUIREMENT/DECISION nodes with `evidenceCount = 0`.

Findings sort by kind order then entity ids; messages carry entity titles.

## UI (Analyze mode, `graph-explorer.tsx`)

- Entering Analyze mode fetches the analysis; the panel (`graph-analyze-panel`) lists every finding with kind, severity, and message (`graph-analyze-finding`, `data-finding-kind`). Empty analysis → `graph-analyze-empty`.
- **Badges propagate**: every entity appearing in any finding gets a `findings` chip on its canvas node (`graph-node-finding-badge`, via `flagged` node data from `projectionToFlow`).
- Clicking a finding selects its first entity in the inspector and highlights the finding's edges on the canvas (violet `graph-edge-trace` styling shared with Trace mode). Leaving Analyze mode clears the edge highlight; badges persist while the analysis is loaded.

## Verification

- Unit (`graph-contracts.test.ts`, 36 tests): seeded BLOCKS chain + DEPENDS_ON critical candidate (length, dependents, scheduling-honesty message), cycle detection without a through-cycle critical path, orphan/hub/stale/coverage rules, sub-threshold healthy graph → zero findings. Green.
- API `Subphase 3.12.9` (`main.test.ts`): exact 7-finding set over a 13-node/13-edge seeded project (one per kind), empty project → `[]`, outsider/unknown project 404. Green.
- E2E (`impact-graph.spec.ts`): Analyze panel shows both COVERAGE_GAP findings for the seeded fixture, 2 node badges render, clicking a finding focuses the node in the inspector. Green.
