# 171 — Impact analysis endpoint + AI POTENTIAL pass (3.11.14 Wave B2)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §18 (3.11.14). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.14 B2 row).
MCP evidence: Serena `find_symbol` on `ChangeRequestsService` (methods/loadRow shape) before extending; `get_diagnostics_for_file` on the new service clean. Headroom: impact-report JSON smoke `router:noop` saved=0 — consistent with plans 167/168; bounded slices remain primary.

## 1. Verdict

✅ GO. Acceptance gate met: directly linked artifacts identified correctly (DIRECT/INDIRECT), inferred impacts kept distinct (POTENTIAL), assessment frozen on the CR.

## 2. Design

- Migration `20261224100000_stage31114_impact_report`: `change_requests.impactReportJson` (full report beside the frozen summary).
- `DecisionsImpactService.analyze`:
  - Roots = `targetEntityIds ∪ operation targets ∪ initiatingDecisionId`; empty roots → 400.
  - Deterministic `traverseImpact` over the project graph (edges via project entity ids — `Relationship` carries no `projectId`).
  - AI POTENTIAL pass (`DECISION_IMPACT_JSON_REQUEST`, fake branch flags a vocabulary-sharing candidate): entities the graph didn't reach (cap 60) → potential edges; ids validated against the candidate set server-side.
  - Frozen `impactAssessment` written verbatim per the 3.11.1 shape: summary with per-level counts, `affectedEntityIds` = DIRECT+CONFIRMED, riskLevel (HIGH on conflicts/≥10 affected, MEDIUM on any nodes, else LOW), `assessedAt`. CR `version` increments; re-analysis overwrites both fields.
  - `GET /change-requests/:id/impact-report` returns the stored report (404 before first analysis).
- Routes: `POST /change-requests/:id/analyze`, `GET /change-requests/:id/impact-report`.
- Web: "Analyze impact" / "Impact report" buttons in the changes panel; level-grouped report rendering (CONFIRMED/DIRECT/INDIRECT/POTENTIAL/UNRESOLVED + conflicts).

## 3. Tests / gate

| Gate                                | Result                                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| MiMo probe (`req3112-b2-probe.mjs`) | 13/13 — requirement DIRECT, task INDIRECT, report persisted, frozen assessment stored (first run 10/13 exposed TASK payload fixture error; fixed) |
| E2E `decision-impact.spec.ts`       | pass — levels, persistence, empty-target 400, pre-analysis 404, viewer 403, outsider 404, panel UI                                                |
| Typecheck                           | 21/21                                                                                                                                             |
| Serena diagnostics (new service)    | clean                                                                                                                                             |

## 4. Deferrals

- Staleness detection (graph changed since `assessedAt` → STALE state) — Wave F/G territory; re-analysis is explicit today.
- Semantic reference mining over document text (beyond title/vocabulary candidates).
