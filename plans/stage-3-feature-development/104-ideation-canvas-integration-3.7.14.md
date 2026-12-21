# Stage 3.7.14 — Canvas Integration (Implementation Plan)

Status: Implemented against §18 of `docs/plans/stage_3.7.md` (subphase 3.7.14). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. "Visualize concept" needs no model: a mind map / opportunity tree is a deterministic projection of structured concept fields (center = concept, facets = problem/users/value/capabilities/risks/questions, leaves = capabilities). Building it with the shared template helpers (`tplNode/tplConn/tplDoc`, RADIAL layout) and creating it through the normal 3.6 `CanvasService.createCanvas` path keeps one canvas system, one validation path, one artifact lifecycle.

## 2. Design

- **API**: `POST /concepts/:id/visualize {canvasType: MIND_MAP|OPPORTUNITY_TREE}` → creates canvas via CanvasService, stamps `concept.canvasArtifactId`, appends a `CANVAS` evidence ref, audit `concept.generated` (source `visualize`).
- **Helpers exported**: `canvas/template-helpers.ts` now re-exported from the shared canvas barrel (were internal to template builders).
- **UI**: per-concept "Visualize as mind map / opportunity tree" buttons, "Canvas linked" chip when stamped.

## 3. Tests and gate

| Gate                                                                                                         | Result                                            |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| E2E `ideation-integrations.spec.ts` (visualize → Canvas linked; API `canvasArtifactId` set, CANVAS evidence) | pass (fake provider; visualization is model-free) |
| API health-debug probe (visualize endpoint end-to-end)                                                       | pass                                              |

## 4. Honest deferrals

No AI-generated diagram variant (the 3.6 AI generate path remains available from Canvas Studio for free-form guesses; concepts already carry the structure). Re-visualizing creates a new canvas rather than updating the old one — deliberate copy-forward, consistent with canvas revision philosophy.
