# Stage 3.9.7 — Initiative/Feature Planning & Linking (Implementation Plan)

Status: Implemented against §11 of `docs/plans/stage_3.9.md` (subphase 3.9.7). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The hierarchy itself (initiative → feature via `parentId`, cycle-guarded) already landed in Wave A; §11's remaining substance is typed linking to requirements/goals, which reuses the Relationship engine instead of inventing a parallel link store — `dependencyIds`/`requirementIds` were already derived read views, and `goalIds` joins them the same way.

## 2. Design

- **Link types** (`roadmapLinkTypeSchema`): IMPLEMENTS (item → REQUIREMENT), CONTRIBUTES_TO (item → GOAL), RELATES_TO (either). Type/target mismatch → 400; missing or cross-project target → 404 ("Link target not found in this project"); duplicate edge → 409 via unique constraint mapping.
- **Endpoints:** `POST|GET roadmap-items/:id/links`, `DELETE roadmap-items/:id/links/:linkId`, `GET projects/:id/roadmap-link-targets` (requirement+goal rows with titles/keys for pickers). Writes are member-gated; audit `itemUpdated` with link metadata.
- **DTO:** `RoadmapItemDto.goalIds` added (shared schema + mapper `withLinks` groups DEPENDS_ON/IMPLEMENTS/CONTRIBUTES_TO in one query) — powers the Goal-Based view (3.9.6).
- **Progress rollup:** initiative descendants counted client-side from the loaded item set (`Progress: X/Y completed (Z%)` in the links panel) — read-only, no derived persisted state to drift.
- **UI:** `roadmaps-item-links-panel.tsx` — type-aware target picker (IMPLEMENTS restricts to requirements, CONTRIBUTES_TO to goals), remove actions, empty states.

## 3. Tests and gate

| Gate                                                                                                                                                                        | Result                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| E2E `roadmap-views.spec.ts` (IMPLEMENTS link created via API, visible in links panel with requirement title; initiative progress `0/2 completed (0%)`; goal-based grouping) | pass                                                                                                                                 |
| Typecheck 21/21                                                                                                                                                             | pass                                                                                                                                 |
| Acceptance gate: initiatives/features linked to requirements and goals                                                                                                      | pass (goal linking via CONTRIBUTES_TO exercised through the same endpoint family; spec asserts the requirement path + goal grouping) |

## 4. Honest deferrals

Progress rollup is client-side over loaded items (no server rollup endpoint — a paged project would need one); no bulk linking; RELATES_TO is single-direction from the item; no link confidence/evidence metadata (3.9.14 risk/intelligence territory).
