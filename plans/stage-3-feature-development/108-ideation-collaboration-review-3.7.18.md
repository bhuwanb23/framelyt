# Stage 3.7.18 — Collaboration & Review (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.7.md` (subphase 3.7.18). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and deliberately reuses the document-comments pattern from 3.4 rather than inventing a second system: `IdeationComment` rows (created in the 3.7.2 migration) attach to either an idea or a concept, support one level of threading via `parentId`, carry a `mentions` array, and resolve/reopen via a `resolvedAt` timestamp. Review flow is the idea lifecycle status (`UNDER_REVIEW` in the transition table) driven from the same history panel as 3.7.17, transition-validated server-side so illegal jumps return the standard 400.

## 2. Design

- **API** (`comment.service.ts` + `history.controller.ts`): `POST /ideas/:id/comments`, `POST /concepts/:id/comments` (exactly one parent required; `parentId` validated against the same parent), `GET /ideas/:id/comments`, `GET /concepts/:id/comments` (newest first), `PATCH /comments/:id/resolve?resolve=false` to reopen.
- **Review status**: the history panel's idea-status select PATCHes the idea through the existing transition-validated update path — reviewers move `STRUCTURED → UNDER_REVIEW → VALIDATING` explicitly; nothing auto-advances.
- **UI**: comment composer + list with Resolve/Reopen buttons, resolved badge; "View activity" feed (3.7.17) doubles as the review trail.

## 3. Tests and gate

| Gate                                                                                                           | Result |
| -------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `ideation-history.spec.ts` (post comment → visible; resolve → "Resolved" badge; idea status RAW→EXPLORING) | pass   |
| API spot-check in-spec (`GET /ideas/:id/comments` returns body + truthy `resolvedAt`)                          | pass   |

## 4. Honest deferrals

Mentions are **stored, not delivered** — there is no notification system to fan out to (same deferral as document comments in 3.4). No @-autocomplete picker; mentions are whatever the client sends (currently `[]` from the web composer). No real-time presence/co-editing — async comments only, per the locked 3.6/3.7 collaboration stance. Threading is one level deep.
