# Stage 3.8.16 — Versioning & Change Management (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.8.md` (subphase 3.8.16). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and mostly already true since Wave A: every update writes an immutable `RequirementRevision` (snapshot + actor + change reason) and enforces optimistic concurrency (409 on stale `expectedVersion`). This subphase exposes that history properly — detail, field-level diff, and copy-forward restore — rather than building a second versioning system. The one design decision worth recording: restore is **copy-forward only** (the snapshot's editable fields are applied as a brand-new revision via the normal update path); history is never rewritten or truncated, and an ARCHIVED lifecycle restores to DRAFT rather than resurrecting silently.

## 2. Design

- **List/detail:** `history.service.ts` lists revisions ascending (`requirementRevisionSummarySchema` from Wave A); detail returns the parsed snapshot (`title`, entity status, lifecycle, payload) with defensive legacy defaults for pre-3.8 rows.
- **Field diff:** `GET /requirements/:id/revisions/diff?from=&to=` flattens `{title, ...payload}` for both versions (target defaults to current), compares by JSON equality, and reports `{field, before, after}` per changed field (absent → `null`). Query params validated by zod before the service (400 on malformed).
- **Restore:** builds a patch from the snapshot's editable fields only (title, statement→description, type/priority/scope/parent, rationale/objective/targetUser/owner/release/risk/verification, questions, origin, criteria exception, criteria — defensively filtered to schema-valid items — and prioritization with the score stripped so it is recomputed server-side). Lifecycle restores only as ARCHIVED→DRAFT; empty patch → 400. Delegates to `updateRequirement` with the _current_ version (409 still possible if raced) and default reason `Restored from version N (copy-forward)`.
- **UI:** history panel — revision rows (version, reason, date) with per-row view/restore, snapshot viewer, from/to diff selects (to defaults to current), and `field: before → after` diff output.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                          | Result                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Fake-provider probe `req-wavee-probe.mjs` (revisions ≥4 after review+edit churn ✓; diff v1→current includes `statement` ✓; revision 1 snapshot title intact ✓; restore → new version v7 ✓; history grows by exactly one, nothing rewritten ✓) | pass (within 29/29 probe) |
| E2E `requirements-governance.spec.ts` (diff v1→current shows `statement`; Restore version 1 reverts editor description to the original text; v1 row still listed afterwards)                                                                  | pass                      |
| Requirements regression (6 specs, `--workers=1`)                                                                                                                                                                                              | pass (6/6)                |
| `turbo run typecheck`                                                                                                                                                                                                                         | pass (21/21)              |

## 4. Honest deferrals

Diff is field-level over the flattened payload (nested criteria/prioritization changes surface as whole-value before/after, not sub-field diffs). Restore applies editable fields only — evidence links, dependencies, and review history are separate records and are intentionally not rewound (they remain rows pointing at the requirement; supersession linking is the mechanism for "replaced by", tracked in 3.8.16 via `SUPERSEDES` relationships from Wave C).
