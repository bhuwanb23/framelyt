# 164 — Decision relationship intelligence (Stage 3.11.10)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §14 (3.11.10). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.10. Serena/Headroom absent in-agent (per-wave check; bounded fallback, logs `brag-output\work\req311-wavej-*`).

## §1 Verdict

Gate **passed**: an approved decision traces to its connected goals/requirements/decisions — link creation over the Relationship engine (its pair validation remains authoritative), the four blueprint types appended (SUPPORTS/EXCLUDES/AFFECTS/CONSTRAINS — mapping onto the original nine was lossy), transitive supersession chains both directions, related-decision discovery via shared neighbors, and missing-link detection (approved-but-unlinked, alternatives-without-selection).

## §2 Design

- `relationshipTypeSchema` append-extended 9→13 (append-only, backward compatible); DECISION RULES gain the four types + FEATURE/ROADMAP/SOURCE targets.
- Shared `decisions/links.ts`: create input (8 decision types), links view, lite decision, supersession chain, related, missing-links schemas.
- `DecisionsLinksService`: create delegates to `RelationshipsService.createRelationship` after a decision read-gate; list via graph outgoing/incoming; BFS supersession traversal (depth ≤10, deterministic); related = shared-neighbor scoring + supersession flag; missing-links over normalized lifecycle (legacy ACCEPTED counts APPROVED).
- UI: `decisions-links-panel.tsx` — outgoing/incoming with entity titles (project entity map), create form (target picker + type select), missing-links readout.

## §3 Tests / gate

| Check                        | Result                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shared/api builds            | clean                                                                                                                                                    |
| web build                    | clean (enum widening broke nothing)                                                                                                                      |
| typecheck                    | 21/21                                                                                                                                                    |
| E2E `decision-links.spec.ts` | 1 passed first try (SUPPORTS 201, self-link 400, viewer 403, chain both ways, related via goal+supersession, missing-links, outsider 404, UI edge label) |

## §4 Honest deferrals

- Link types beyond DECISION rules are unchanged; other source types cannot yet emit SUPPORTS etc. (only DECISION rules extended — deliberate scope).
- Related discovery is 1-hop shared-neighbor only (no weighted graph ranking beyond shared count + id tie-break).
- No link delete/edit UI (engine DELETE exists; panel is create+read for v1).
- Chain traversal loads project SUPERSEDES edges in memory (≤1000 decisions cap from Wave B).
