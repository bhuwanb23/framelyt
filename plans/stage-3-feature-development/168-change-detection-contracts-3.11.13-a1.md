# 168 — Change detection contracts + materiality engine (3.11.13 Wave A1)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §17 (3.11.13). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.13 A1 row).
MCP evidence: Serena `find_symbol` on `DecisionsService/getDecisionHistory` (revision surface: `DecisionRevision.snapshotJson` per version) + `rg -l revision` scoped to decisions module before any read. Headroom: snapshot-JSON smoke `router:noop`, tokens_saved=0 (117→117) — not adopted; bounded reads remain primary.

## 1. Verdict

✅ GO. Pure deterministic engine shipped in shared contracts; persistence + API land in Wave A2.

## 2. Design

`packages/shared/src/decisions/detection.ts` (barrel-exported):

- Categories: SCOPE, REQUIREMENT, PRIORITY, SCHEDULE, RESOURCE, TECHNICAL_DECISION, PRODUCT_STRATEGY, EVIDENCE, DEPENDENCY (blueprint §17).
- Materiality: COSMETIC < MINOR < MATERIAL < CRITICAL (ranked bump; highest rule wins).
- `diffSnapshots(before, after)`: shallow field diff; string equality is formatting-insensitive (`normalizeText`: lowercase, punctuation→space, collapse whitespace); primitive arrays compared as multisets.
- `classifyChange({entityType, entityId, fieldChanges, relationshipDelta?, beforeStatus?})`:
  - CRITICAL: status leaves APPROVED; selectedAlternativeId/category change while APPROVED.
  - MATERIAL: material field (title/question/choice/category/selectedAlternativeId/status/statement/outcome/priority/scope) added/removed/modified; relationship removed from APPROVED entity.
  - MINOR: meaningful text-field wording change; relationship added; other fields.
  - COSMETIC: formatting-only or empty diff.
  - Category inferred per-field (`FIELD_CATEGORY`), dominant severity wins; link-only → DEPENDENCY.
- `detectChange(...)` convenience (diff + classify, beforeStatus defaults from `before.status`), `isQueueWorthy` (non-COSMETIC enters review queue).
- DTOs frozen for A2: `changeDetectionDtoSchema` (incl. reviewable `aiClassification`), confirm (reviewer override) / dismiss inputs.

## 3. Tests / gate

| Gate                         | Result                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------- |
| Shared build                 | pass (`req3112-a1-shared-build.log`)                                          |
| Shared units                 | 84/84 (77 prior + 7 new detection fixtures: cosmetic vs material vs critical) |
| Headroom snapshot-JSON smoke | saved=0, not adopted                                                          |

## 4. Deferrals

- `change_detections` persistence, scan job, AI semantic classification, review queue UI → Wave A2.
