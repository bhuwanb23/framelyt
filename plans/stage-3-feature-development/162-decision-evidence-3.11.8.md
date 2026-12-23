# 162 — Evidence & rationale intelligence (Stage 3.11.8)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §12 (3.11.8). Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.8. Serena/Headroom absent in-agent (per-wave check; bounded fallback, logs `brag-output\work\req311-waveh-*`).

## §1 Verdict

Gate **passed**: a user can trace a decision to its recorded rationale and supporting/opposing evidence — evidence CRUD (kind × stance, same-project entity provenance enforced), a provenance endpoint assembling decision + 6-section rationale completeness + evidence + revision history + linked entities, and an evidence panel UI showing completeness (n/6 + missing sections) with add/remove.

## §2 Design

- Frozen Wave A contracts used as-is (evidence kind/stance enums, DTO, create input); additions in `core.ts`: evidence update input, `rationaleCompletenessSchema` (problem / alternativesConsidered / whySelected / evidence / uncertainty / reconsiderationTriggers), linked-entity + provenance types.
- `DecisionsEvidenceService`: per-file loader (member-write / read-gate), entityId cross-project rejection (400), audit events (`decision.evidence_added/updated/removed`), completeness computed from the record (whySelected OR legacy rationale text counts).
- UI: `decisions-evidence-panel.tsx` (add form with kind/stance selects, remove buttons, completeness line), prevIdRef reset on selection change.

## §3 Tests / gate

| Check                           | Result                                                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shared/api builds               | clean                                                                                                                                                    |
| web build                       | clean                                                                                                                                                    |
| typecheck                       | 21/21                                                                                                                                                    |
| E2E `decision-evidence.spec.ts` | 1 passed after 2 seed fixes documented below (CRUD round-trip, foreign entityId 400, provenance 4/6 + links + history, viewer 403, outsider 404, UI add) |

Seed corrections during verification (test bugs, not product bugs): GOAL payloads require `outcome`; DECISION relationships allow RELATES_TO (not SUPPORTED_BY) per the relationship RULES table.

## §4 Honest deferrals

- No evidence update UI (PATCH exists API-side; panel offers add/remove only).
- Completeness is presence-based (non-empty), not quality-scored.
- Evidence `entityId` provenance is validated but not yet rendered as a navigable link in the panel.
