# Stage 3.7.7 — Structured Concept Development (Implementation Plan)

Status: Implemented against §11 of `docs/plans/stage_3.7.md` (subphase 3.7.7). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Concepts are ordinary human-owned records with the full blueprint field set (problem, target users, solution, value proposition, capabilities, differentiation, evidence, risks, open questions); the AI only ever _proposes drafts_. Editable evidence links arrive in Wave E (3.7.15) — the column and DTO shape exist now, the attach UI later.

## 2. Design

- **API** (`ConceptService`): `POST /ideas/:id/concepts` (single draft, title-conflict 409), `POST /ideas/:id/concepts/bulk`, `GET /ideas/:id/concepts`, `GET /concepts/:id`, `PATCH /concepts/:id` (version-checked 409, status moves validated against shared `CONCEPT_STATUS_TRANSITIONS`, illegal move 400). Branch membership validated when supplied → 400 on foreign branch.
- **Authz**: concept access resolves through its idea's project (outsider 404, viewer 403 on writes) — no separate concept-level ACL.
- **UI** (`ideation-concepts-panel.tsx`): concept list (title/status/version), edit form over the full draft field set with status select, cancel-safe editing; manual create shares the same form.

## 3. Tests and gate

| Gate                                                                                                            | Result        |
| --------------------------------------------------------------------------------------------------------------- | ------------- |
| E2E `ideation-concepts.spec.ts` (create via brainstorm, edit + `DRAFT→DEVELOPING`, illegal transition rejected) | pass (fake)   |
| API + web builds, typecheck                                                                                     | pass per-wave |

## 4. Honest deferrals

No delete — concepts retire via `ARCHIVED`. No field-level diff UI (3.7.17 history owns diffs). Evidence attach UI is Wave E.
