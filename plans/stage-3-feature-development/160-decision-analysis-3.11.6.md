# 160 — AI decision analysis (Stage 3.11.6)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §10 (3.11.6). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.6. Serena/Headroom MCP namespaces absent in-agent (checked live again this wave, incl. after the user started the Headroom proxy; `headroom mcp serve` entry added to `.cursor/mcp.json` — takes effect on Cursor MCP reload). Timed compress smoke on real bulk output: hung >32s with zero output (killed) — fresh NO-GO evidence; bounded detached logs (`brag-output\work\req311-wavef-*`) remain the recorded substitute.

## §1 Verdict

Gate **passed**: explanations are grounded in the recorded rationale, evidence titles, linked entities, supersession, and revision count; when no rationale was recorded the API returns `rationaleRecorded=false` + `rationaleSummary=null` (computed server-side from the record, never from model output) and the UI shows an explicit "Rationale was not recorded for this decision." notice.

## §2 Design

- Shared contracts in `packages/shared/src/decisions/analysis.ts`: `explainDecisionInputSchema` (`{question?}`), `decisionAnalysisSchema` (summary, rationaleSummary nullable, supportingEvidence, recordedAssumptions, unresolvedQuestions, affectedEntities, historicalContext, strategicAlignment nullable); result adds `decisionId`, `decisionKey`, `rationaleRecorded`.
- `DecisionsAnalysisService.explain` loads the DTO (authz via DecisionsService), assembles context (evidence rows, relationship edges resolved to titles, revision count, supersession, capture provenance), runs the bounded-repair structured pattern, then forces the not-recorded case server-side.
- Fake provider: `DECISION_EXPLAIN_JSON_REQUEST` branch in ai-core (deterministic recorded-context summary).
- UI: assistant panel "Explain decision" button enabled; renders summary, rationale block or not-recorded notice, evidence/assumptions/questions/affected/history/alignment lists; resets when the selected decision changes (prevIdRef pattern).

## §3 Tests / gate

| Check                                 | Result                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| shared/ai-core/api builds             | clean                                                                                       |
| web build                             | clean                                                                                       |
| typecheck                             | 21/21                                                                                       |
| MiMo probe (`req311-wavef-probe.mjs`) | 11/11 first try (recorded case surfaces assumption; unrecorded case false/null)             |
| E2E `decision-analysis.spec.ts`       | 1 passed (API recorded + not-recorded, outsider 404, UI notice show/hide across selections) |

## §4 Honest deferrals

- Evidence citations depend on `decision_evidence` rows; CRUD arrives in 3.11.8 (Wave H) — until then the context honestly reports "(none recorded)".
- Analysis is single-decision; cross-decision comparison ("compare historical decisions") is snippet-level via supersession/history context here, full comparison belongs with relationship intelligence (3.11.10).
- Freeform `question` is passed to the model but not yet answered field-by-field; the fixed shape answers it implicitly.
