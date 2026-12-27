# 228 — Product Analytics Learning & Review Engine (3.14.19)

Status: Completed (completion slice 3.14.13–24, Wave 7 of 13)
Tracker: row `3.14.19` in `docs/07-development-plan/03-progress-tracker.md`

## MCP evidence

- Serena (`user-serena`): diagnostics `{}` on `learnings-panel.tsx` and `analytics.service.ts`.
  10|- Headroom (`user-headroom`): 0 saved this wave.
- RTK: shared tests `PASS (75)`; logs `brag-output\work\req3142-w7-*`.

## §1 Verdict

Approved learnings become traceable Product Brain records without overwriting original evidence or decisions: learnings draft with the full structured record (hypothesis, expected, observed, interpretation, limitations, confidence, reviewer, review date), links to decision/metric/evidence/outcome-review/experiment are validated in-project, approval is an optimistic status transition that touches only the learning row, and due reviews list deterministically.

## §2 Design

- Shared (additive): structured fields on create/DTO, `learningConfidenceSchema`, status enum gains DRAFT (create→approve→archive lifecycle; ACTIVE/ARCHIVED semantics unchanged), pure `isLearningReviewDue`, link ids for outcome reviews and experiments.
- Storage: migration `20261226171600_stage314_learning_fields` on `product_learnings`.
- API: `POST/GET /projects/:id/analytics/learnings`, `GET .../learnings/due`, `POST .../:learningId/approve` (DRAFT→ACTIVE, 409 otherwise/stale), `POST .../:learningId/archive`; audits `learning.created/approved/archived` (entity `learning`).
- UI: `learnings-panel.tsx` — draft form against selected metric, due-review section, repository list with Approve/Archive actions.

## §3 Gates

| Gate                              | Result                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| Shared build + units              | pass; analytics tests 75/75 (due predicate, DRAFT DTO parse)                                        |
| 30                                |                                                                                                     | Typecheck | 21/21 fresh |
| Builds api+web                    | pass                                                                                                |
| E2E `analytics-learnings.spec.ts` | 1 passed (DRAFT→ACTIVE→ARCHIVED, 409 double-approve, due list, 400 unknown evidence, panel approve) |
| Serena diagnostics                | `{}`                                                                                                |

## §4 Deferrals

- Learnings are repository side-table records linked to Product Brain entities; minting a distinct LEARNING entity type is a product-brain schema decision deferred beyond this slice.
- Review reminders are queryable (due endpoint + panel); push notifications belong with alerting preferences (3.14.20) at most in-app.
