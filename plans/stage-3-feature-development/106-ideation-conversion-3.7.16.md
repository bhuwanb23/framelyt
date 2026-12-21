# Stage 3.7.16 — Concept-to-Artifact Conversion (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.7.md` (subphase 3.7.16). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and deterministic by design: conversion assembles sections/requirements from concept fields with no model call, so the preview is _exactly_ what apply persists (the canvas/document conversion lesson). Preview → confirm with provenance stamped back onto the concept (`convertedArtifactId` + evidence refs), audit `idea.converted`.

## 2. Design

- **Targets**: `DOCUMENT` → product-brief Document via `DocumentsService.createDocument` (`PRODUCT_BRIEF`, ProseMirror from `generatedOutputToProseMirrorDocString`); `REQUIREMENTS` → one DRAFT `REQUIREMENT` ProductEntity per capability (`ProductBrainService.createEntity`); `ROADMAP` → ROADMAP artifact whose JSON payload lists the candidates.
- **API**: `POST /concepts/:id/convert-preview {target}` → `{title, sections, requirements, summary}`; `POST /concepts/:id/convert {target, title?}` → `{artifactId, entityIds, conceptId, convertedAt}`.
- **UI**: target select → Preview conversion (section list) → Confirm conversion; result notice + "Converted artifact linked" chip.

## 3. Tests and gate

| Gate                                                                                                                       | Result |
| -------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `ideation-integrations.spec.ts` (DOCUMENT preview+confirm; REQUIREMENTS confirm → 2 entities; concept/evidence stamps) | pass   |
| API health-debug probe (both converts end-to-end, evidence FRESH)                                                          | pass   |

## 4. Honest deferrals

ROADMAP payload is a candidates JSON, not a timeline UI (roadmap artifacts have no dedicated renderer yet — creation + provenance is the contract). Re-converting creates fresh artifacts (copy-forward); the concept keeps the latest `convertedArtifactId` while evidence accumulates all of them.
