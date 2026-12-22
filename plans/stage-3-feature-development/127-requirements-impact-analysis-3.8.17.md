# Stage 3.8.17 — Impact Analysis: Living Requirements (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.8.md` (subphase 3.8.17). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the critical rule honored literally: impact analysis is **preview-only**. The endpoint computes a structured diff of a proposed patch against the current requirement, traverses relationships/evidence/hierarchy, classifies affected artifacts, and suggests reviews — then writes nothing but an audit event. Applying a change remains the editor's explicit act through the normal versioned update path; nothing downstream (documents, diagrams, roadmaps) is ever silently rewritten (§3.8.17 critical rule).

## 2. Design

- **Endpoint:** `POST /requirements/:id/impact-preview` (`impact.service.ts`), read-scope (viewers may preview). Input `impactPreviewInputSchema {patch?: {title?, description?, rationale?, scope?}}` — note: the shared package already exports an unrelated `ImpactCategory` (changes.js), so these types are named `requirementImpactCategorySchema`/`RequirementImpactCategory` to avoid a barrel collision.
- **Changes:** per-field before/after for the four patchable fields present in the proposal.
- **Affected set** (deduped, first-wins): both directions of `Relationship` (capped 200) mapped by type — `SUPERSEDES`/`IMPLEMENTS`/`REFINES` → `DIRECT_REFERENCE`, `DEPENDS_ON`/`BLOCKS`/`RELATES_TO` → `DEPENDENCY_IMPACT`, `CONFLICTS_WITH` → `POSSIBLE_CONTRADICTION`, unknown → `REVIEW_REQUIRED`, with `ARCHIVED` counterparts overridden to `STALE`; parent + children → `DIRECT_REFERENCE`; `SourceReference` evidence → `DIRECT_REFERENCE` for linked sources, unlinked-source rows surfaced by location with `entityId: null`. Each item carries a category-specific review suggestion.
- **Output:** `impactAnalysisSchema {requirementId, requirementKey, changes, affected, summary}` where the summary states plainly that nothing was written. Audited as `requirement.impact_previewed` with change/affected counts.
- **UI:** impact panel — proposed title/description/scope inputs (empty = keep current), result region with summary, change list, and categorized affected items with suggestions.

## 3. Tests and gate

| Gate                                                                                                                                                                                                           | Result                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fake-provider probe `req-wavee-probe.mjs` (title change previewed ✓; dependent REQ-002 + evidence item both flagged ✓; counterpart version byte-identical after preview ✓; summary says nothing was written ✓) | pass (within 29/29 probe) |
| E2E `requirements-governance.spec.ts` (proposed title via panel → result contains REQ-002 + "Nothing was written"; API re-read proves REQ-002 version unchanged)                                               | pass                      |
| Requirements regression (6 specs, `--workers=1`)                                                                                                                                                               | pass (6/6)                |
| `turbo run typecheck`                                                                                                                                                                                          | pass (21/21)              |

## 4. Honest deferrals

Traversal is one hop over relationships + hierarchy + evidence (no transitive closure — transitive impact classification would multiply false positives; the suggestion text says "review", not "rewrite"). There is no apply-from-preview button by design: the reviewed change is made in the editor (or via a handoff document in 3.8.19), keeping one write path with full revision history. Roadmap/task impact appears when those stages exist — categories and traversal already generalize via entity type.
