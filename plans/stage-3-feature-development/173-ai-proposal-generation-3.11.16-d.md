# 173 — AI change proposal generation (3.11.16 Wave D)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §20 (3.11.16). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.16 row).
MCP evidence: Serena `find_symbol` on challenge/analysis context assembly before designing the prompt; `get_diagnostics_for_file` clean on the new service. Headroom: proposal-payload class proven noop in earlier smokes — bounded slices used (`req3112-d-*`).

## 1. Verdict

✅ GO. Acceptance gate met: coherent schema-valid proposal with traceable targets; server remains the authority (validation, version stamps, protected flags).

## 2. Design

- `POST /change-requests/:id/generate-operations` (`DecisionsProposalService`): bounded-repair structured generation (`DECISION_PROPOSE_JSON_REQUEST`, fake branch mirrors the matcher), then server-side validation:
  - targets must exist in the CR's project (unknown ids dropped + reported);
  - kind normalized to UPDATE/SCOPE_REMOVE/DEFER/CANCEL/CREATE_DECISION/REVIEW_FLAG;
  - `expectedVersions` stamped from live entity versions (merged with prior stamps);
  - APPROVED-decision targets flagged `payload.requiresApproval/protectedTarget` + listed in `protectedTargetIds` (status derived from payload `lifecycleStatus` — `toDecisionDto` requires full rows and threw on partial selects; caught by E2E).
  - Generation only in DRAFT/ANALYZING/REJECTED (else 409); viewer 403.
- Operations persist onto the CR (draft-only; application is Wave E). Result envelope: `{changeRequest, operations, droppedTargetIds, protectedTargetIds}`.
- Web: "Generate operations" button + review block in the changes panel (protected ops annotated).

## 3. Tests / gate

| Gate                                                                  | Result                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MiMo probe (`req3112-d-probe.mjs`, real `mimo-v2.6:9b`)               | 13/13 final run — valid ops, same-project targets, version stamps, persistence (protected-flag path covered deterministically by E2E fake branch; real-model runs targeted the approved decision in 2 of 3 runs) |
| E2E `decision-proposal.spec.ts`                                       | pass — stamps, protected flag on APPROVED decision, 409 outside working states, viewer 403, outsider 404, UI review block                                                                                        |
| E2E `decision-simulation.spec.ts` (regression after panel extraction) | pass                                                                                                                                                                                                             |
| Typecheck                                                             | 21/21                                                                                                                                                                                                            |
| First-run catches                                                     | partial-row `toDecisionDto` throw (fixed via payload-status derivation); spec stale-version after UI generate (refetch)                                                                                          |

## 4. Deferrals

- Operation payload schemas per kind (Wave E executors define apply semantics).
- Multi-CR batch generation.
