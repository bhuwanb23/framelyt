# Stage 3.7.17 — Evolution & Decision History (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.7.md` (subphase 3.7.17). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and mirrors the canvas history pattern from 3.6: immutable full-snapshot revision rows (`IdeationRevision`, created in the 3.7.2 migration alongside the other ideation tables), field-level string diffs between any two versions, and restore as **copy-forward** — applying an old snapshot as a new version rather than rewriting history. `ConceptDecision` records give the "why we picked this" narrative the blueprint asks for, with rationale captured at decision time. Activity is projected from `AuditEvent` rows (no parallel event log).

## 2. Design

- **Snapshots**: `IdeationService.recordRevision` writes an `IdeationRevision` row (entity kind + id + version + JSON snapshot) on idea create/update, concept create/bulk-create/update, variant promote, and decision-driven status changes.
- **API** (`history.controller.ts`): `GET /ideas/:id/revisions`, `GET /concepts/:id/revisions`, `GET .../revisions/:version`, `GET .../revisions/:from/diff/:to` (per-field `{field, from, to}` string compare, `version`/`updatedAt` excluded), `POST .../revisions/:version/restore` (copy-forward: editable fields re-applied at version+1, new snapshot, audit `idea.restored`/`concept.restored`).
- **Decisions**: `POST /concepts/:id/decisions {outcome, rationale}` persists a `ConceptDecision`; `SELECTED`/`REJECTED` also move the concept status (decision is the authority) and sync the parent idea status only when the transition is legal per `IDEA_STATUS_TRANSITIONS`. `GET /concepts/:id/decisions`, `GET /ideas/:id/decisions`.
- **Activity**: `GET /ideas/:id/activity` — audit events for the idea and its concepts, newest first (take 100), mapped to `{action, entityKind, entityId, createdAt, actorId}`.
- **UI**: history panel — per-concept revision list with Diff (first→last) and per-version Restore, decisions list + outcome/rationale recorder, activity feed (latest 12).

## 3. Tests and gate

| Gate                                                                                                                                                        | Result |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `ideation-history.spec.ts` (edit → v2 snapshot; diff shows `title`; decision SELECTED + rationale → concept SELECTED; restore copy-forward +1 revision) | pass   |
| API spot-checks in-spec (revisions ≥3, diff title→"refined", decision persisted, activity contains `idea.created` + `concept.selected`)                     | pass   |
| `pnpm --filter @onesource/api build`, eslint `src/ideation`, `turbo run typecheck` (21/21)                                                                  | green  |

## 4. Honest deferrals

Snapshots are recorded on idea/concept create+update+promote+decision-status-change, but **not** on evidence/visualize/convert bumps (those increment `version` without a snapshot — restore therefore cannot roll back evidence attachments). Diff is a shallow per-field string compare (no nested JSON diff). Decision `SELECTED` bypasses `CONCEPT_STATUS_TRANSITIONS` by design (the decision record is the authority); the idea-level sync still respects the idea transition table.
