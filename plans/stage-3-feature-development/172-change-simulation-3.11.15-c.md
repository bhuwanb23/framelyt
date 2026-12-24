# 172 — Change simulation & alternatives (3.11.15 Wave C)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §19 (3.11.15). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.15 row).
MCP evidence: Serena `find_referencing_symbols` on `computeSchedule` (located `RoadmapsScenariosService.simulateInternal` reuse point) + `get_diagnostics_for_file` clean on the new service. Headroom: simulation-dump class proven noop in Wave 0/A1 smokes — bounded slices used (`req3112-c-*`).

## 1. Verdict

✅ GO. Acceptance gate met: scenario analysis never modifies approved product state (asserted in-service and in E2E).

## 2. Design

- Migration `20261224110000_stage31115_change_simulations`: isolated `change_simulations` rows (assumptions + computed output + `canonicalUnchanged` proof flag).
- `DecisionsSimulationService.simulate` delegates to the existing 3.9.13 `RoadmapsScenariosService.simulate` (pure in-memory clone + CPM engine) — now exported from `RoadmapsModule`; `DecisionsModule` imports it.
- Canonical fingerprint (CR version + roadmap-item count/version-sum/max-updatedAt) captured before/after; drift would flip `canonicalUnchanged=false` on the persisted row.
- Cross-project roadmap → 400; viewer simulate → 403.
- Scenario kinds DELAY / REMOVE_ITEMS / REDUCE_CAPACITY / INCREASE_CAPACITY / COMBINED map onto roadmap assumptions (delays, excludeItemIds, capacityChangePercent); label carries free-form intent ("postpone WhatsApp by six weeks").
- Routes: `POST /change-requests/:id/simulate`, `GET /change-requests/:id/simulations`, `GET /change-simulations/:id`.
- Web: roadmap/item/kind selectors + Simulate button in the changes panel; comparison block (finish shift, delayed items, critical-path flag, canonical-unchanged proof).

## 3. Tests / gate

| Gate                              | Result                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E `decision-simulation.spec.ts` | pass — 30-working-day delay shifts finish, dependent item delayed, item versions byte-identical after, viewer 403, cross-project 400, panel UI |
| Typecheck                         | 21/21                                                                                                                                          |
| Serena diagnostics (new service)  | clean                                                                                                                                          |
| First-run catch                   | web type import error (local vs shared type) fixed pre-E2E                                                                                     |

## 4. Deferrals

- Natural-language scenario parsing ("postpone by six weeks" → structured assumptions) — Wave D proposal generation covers the AI path; simulations stay structured.
- Side-by-side multi-scenario comparison table (panel shows latest run; list endpoint retains history).
