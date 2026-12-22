# Stage 3.7.15 — Research & Product Brain Evidence (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.7.md` (subphase 3.7.15). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Evidence is a set of validated, timestamped references — attach checks the target exists _in this project_ (foreign/missing → 400, duplicates → 400), and health is computed deterministically at read time: `FRESH` (unchanged since attach), `STALE` (target `updatedAt` after `attachedAt`), `BROKEN` (target gone/foreign). No background scanner, no model judgment — timestamps only.

## 2. Design

- **API**: `POST /concepts/:id/evidence {kind, refId, label?, note?}` (label defaults from the target server-side; `attachedAt` stamped), `POST /concepts/:id/evidence/remove`, `GET /concepts/:id/evidence-health`, `POST /ideas/:id/research-session {question?}` → existing `ResearchService.createSession` (PRODUCT_DISCOVERY, title/question derived from the idea).
- **Kinds**: ENTITY (ProductEntity), FINDING (ResearchFinding via session), SOURCE (ResearchSource via session), ARTIFACT, CANVAS (artifact type-gated to CANVAS/DIAGRAM).
- **UI**: evidence list with remove, kind+refId attach form, "Check health" inline verdicts, "Start research on this idea" button.

## 3. Tests and gate

| Gate                                                                                            | Result |
| ----------------------------------------------------------------------------------------------- | ------ |
| E2E `ideation-integrations.spec.ts` (canvas evidence FRESH; research session launched + notice) | pass   |
| API health-debug probe (CANVAS/ARTIFACT/ENTITY all FRESH after attach)                          | pass   |

> Bug found & fixed: `DocumentDto.id` is the Document _row_ id (artifact id is `artifactId`) — conversion initially stamped the row id, health correctly reported BROKEN; fixed to stamp `doc.artifactId`. The health check earning its keep on day one.

## 4. Honest deferrals

Attach UX is id-based (no entity/finding picker yet — the refId field accepts pasted ids; a picker reusing Brain search is a follow-up). STALE is timestamp-only: a target edited trivially still reads STALE (safe direction — it asks for a human look).
