# 173 — Graph Analytics & Health (Stage 3.12.19)

Follows doc 172. Spec source: `docs/plans/stage_3.12.md` section 24.

## Backend

- `analyzeGraph(projection, options)` gains an opt-in extended mode. The default 3.12.9 output (seven kinds: BLOCKER_CHAIN, CRITICAL_PATH_CANDIDATE, DEPENDENCY_CYCLE, HIGHLY_CONNECTED, ORPHAN, STALE_LINK, COVERAGE_GAP) is byte-identical when `extended` is off — journey 3.12.9 (exact findings, total 7) passes unchanged.
- Extended findings (health path only): `TASK_WITHOUT_REQUIREMENT` (task with no edge to a REQUIREMENT), `DECISION_WITHOUT_RATIONALE` (decision payload `rationale` missing/blank; payloads are fetched by the health service since projection DTOs don't carry payloads), `ROADMAP_ITEM_WITHOUT_GOAL`, `BOTTLENECK` (≥5 transitive dependents over BLOCKS+DEPENDS_ON via the existing reverse-dependents walk; HIGH at ≥10), `UNREVIEWED_INFERRED` (provenance INFERRED + verification UNVERIFIED — defined over the DTO contract; canonical DB edges are always CONFIRMED today so it fires only on fixture/scenario projections), `BROKEN_REFERENCE` (computed in the health service from raw relationships whose source/target is ARCHIVED — FK cascades make truly-missing endpoints impossible; capped at 10 findings, exact total kept in statistics).
- `GET /projects/:id/graph/health` (`GraphQueryService.getGraphHealth`) returns `GraphHealth { findings, coverage, statistics, generatedAt }`: coverage = totals, nodesByKind, orphanCount, evidenceCoverageRatio (REQ+DEC with evidence), linkedRatio, traceabilityRatio (requirements linked to a DECISION or TASK); empty denominators report 1. Statistics = stale/broken/unreviewed-inferred/hub counts. Outsider → 404 via the projection service.

## UI (Analyze panel health dashboard)

Coverage indicators (evidence/linked/traceability %), statistics line, missing-link report (extended findings with the existing click-to-focus), a "Review relationship suggestions" deep-link that reloads and scrolls to the 3.12.12 suggestions section, and the spec's completeness-vs-quality note verbatim in spirit: coverage describes structure, not correctness.

## Verification

- Unit (`graph-contracts.test.ts`, 63 tests): extended fixture fires each new kind exactly (task set, rationale-less decision, roadmap item, bottleneck dependents=5 MEDIUM, inferred edge, broken ref HIGH with target-endpoint message); default mode on the same shapes emits zero extended kinds. Green.
- API `Subphase 3.12.19` (`main.test.ts`): 14-node/11-edge seeded fixture → exact coverage (`nodesByKind`, evidence 0.3333, linked 1, traceability 1), exact statistics, per-kind findings (DECISION_WITHOUT_RATIONALE=[decBad], TASK_WITHOUT_REQUIREMENT=6 ids, ROADMAP_ITEM_WITHOUT_GOAL=[item], BOTTLENECK=[core] dependents 5, BROKEN_REFERENCE=[archived-target edge] HIGH, COVERAGE_GAP=2, HIGHLY_CONNECTED=[core]), total findings 13, first finding HIGHLY_CONNECTED; empty project clean (ratios 1); `/graph/analysis` on the same project contains zero extended kinds; outsider 404. Green alongside unchanged 3.12.9.
- E2E (`impact-graph.spec.ts` tail): Analyze mode → health dashboard + coverage + statistics visible → suggestions deep-link scrolls to the suggestions section → back to Explore, 4 nodes. Green at the Wave F gate run.
