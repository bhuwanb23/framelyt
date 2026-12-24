# 178 — End-to-End Validation (Stage 3.12.24)

Follows doc 177. Spec source: `docs/plans/stage_3.12.md` sections 29–30.

## The 13-step WhatsApp lifecycle, verified against the accumulated E2E

The journey in `tests/e2e/impact-graph.spec.ts` is a single accumulated
test; each spec step maps to a tail that runs against real UI + API +
database state (seeded via the API in `seedBrain`):

| Step           | Spec expectation                                                    | Verified by                                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 Open         | Requirement root, direct relationships, metadata                    | Initial Graph-tab render (4 nodes/3 edges, counts line) + inspector metadata; deep-link variant in the 3.12.20 tail (Requirements workspace → graph centered on the requirement)                                   |
| 2 Explore      | Expand decisions/tasks/roadmap; valid relationships; no duplicates  | 3.12.5 canvas render, 3.12.6 keyboard selection + Enter-to-focus, 3.12.7 search/filter; node counts asserted at every stage (no duplicate nodes rendered)                                                          |
| 3 Trace        | Recorded evidence path, sources, missing links                      | 3.12.8 trace tail (2 hops req→decision, highlighted edge, missing-evidence flags)                                                                                                                                  |
| 4 Ask AI       | Recorded decision, evidence, highlighted path                       | 3.12.11 assistant-starter tail (answer + citation chips)                                                                                                                                                           |
| 5 Analyze      | Direct/indirect impact of removing the requirement                  | 3.12.10 impact-simulation tail (overlay only, canonical untouched)                                                                                                                                                 |
| 6 Simulate     | Hypothetical removal; canonical unchanged                           | 3.12.13 scenario tail                                                                                                                                                                                              |
| 7 Compare      | Added/removed/modified highlighted; correct diff                    | 3.12.14 compare tail                                                                                                                                                                                               |
| 8 Propose      | Structured ops, affected artifacts, approval requirements           | 3.12.15 prepare-proposal tail                                                                                                                                                                                      |
| 9 Approve      | Authorized approval, base-version checks, apply via domain services | 3.12.16 tail (submit → self-approval blocked → approve subset → apply)                                                                                                                                             |
| 10 Refresh     | New canonical state, correct relationships/versions                 | 3.12.16 applied-state asserts + 3.12.18 freshness tail (real mutation → stale banner → refresh shows new title)                                                                                                    |
| 11 Time travel | Historical relationships restored for viewing; current preserved    | 3.12.17 history tail (as-of load, badges, entity timeline, exit)                                                                                                                                                   |
| 12 Export      | Readable diagram, correct legend, accurate metadata                 | 3.12.21 export tail (JSON/CSV/SVG/PNG downloads of the authorized visible set) + 3.12.22 legend/lens tail                                                                                                          |
| 13 Security    | Unauthorized traversal excluded; nothing leaked                     | New 3.12.24 tail: a second account signed up in-browser gets 401/403/404 on the project graph and zero seeded titles in the body. Exhaustive route-level proof lives in API Subphase 3.12.23 (all 24 graph routes) |

## Quality dataset (spec section 30), deterministic unit test

`graph-contracts.test.ts` builds the controlled dataset in memory:
500 entities with the exact spec census (50 decisions, 100 requirements,
150 tasks, 30 roadmap items, 20 sources, 20 insights, 130 features),
2,000 relationships (100 req→dec, 130 task→req, 50 dec→feature,
20 insight→req, 1,700 stride filler that provably avoids the orphan set),
20 intentionally missing relationships (tasks e280–e299 get no requirement
edge), 20 rationale-less decisions (payloads supplied for decisions
e0–e29 only), 20 removal scenarios.

Metrics asserted exactly:

- Canonical node identity preservation 100% — `projectionToFlow` emits the
  identical 500-id set; duplicate canonical nodes 0.
- Recorded edge correctness — 2,000 edges in, 2,000 flow edges out.
- Missing-link detection — extended analysis flags exactly the 20 orphan
  tasks (`TASK_WITHOUT_REQUIREMENT`) and exactly the 20 rationale-less
  decisions (`DECISION_WITHOUT_RATIONALE`).
- Graph diff correctness 100% on the fixture — scenario (remove e50, add
  e-new, retitle e51) diffs to addedNodes [e-new], removedNodes [e50],
  modifiedNodes [e51], addedEdges 0, and every removed edge incident to e50.
- Scenario isolation failures 0 — across all 20 removal scenarios the base
  projection is byte-identical afterwards (JSON snapshot equality), and
  each scenario result excludes the removed node and its incident edges.
- Unauthorized exposure 0 — API Subphase 3.12.23 sweep (24 routes).

## Verification

- Unit (`graph-contracts.test.ts`, 81 tests): the five quality-dataset
  assertions above. Green.
- E2E (`impact-graph.spec.ts`): full accumulated journey incl. the new
  Step-13 outsider tail. Green solo (26.8s).
