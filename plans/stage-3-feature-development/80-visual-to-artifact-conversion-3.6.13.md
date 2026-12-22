# Stage 3.6.13 — Visual-to-Artifact Conversion (Implementation Plan)

Status: Implemented against §17 of `docs/plans/stage_3.6.md` (subphase 3.6.13), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. All eight blueprint conversions target **Document artifacts** (USER_STORIES, FEATURE_SPEC, TECHNICAL_SPEC, BUSINESS_CASE, RELEASE_PLAN, RESEARCH_REPORT, PRODUCT_BRIEF), so one conversion engine — model sections assembled and validated exactly like document generation (3.4.6) — serves the whole table behind a pure registry. Node→TASK entity creation is the one blueprint output deferred (see §4).

## 2. Design

- **Shared registry** (`conversions.ts`): 8 kinds with title/description/documentType/sourceCanvasTypes/prompt guidance; `conversionKindsForCanvasType` filters the web menu, the API re-enforces applicability (mismatch → 400). RESEARCH_THEMES is selection-driven (sticky clusters on any canvas).
- **API** (`canvas-conversion.service.ts`): `POST /canvases/:id/convert-preview {conversionKind, elementIds?}` — source elements (selected or whole canvas) rendered as labelled lines, model returns sections, server assembles validated ProseMirror via `generatedOutputToProseMirrorDocString` + block-id validation; preview carries `sourceElementIds`. `POST /canvases/:id/convert/apply` re-validates ids against the stored document, creates via `DocumentsService.createDocument`, then stamps provenance.
- **Provenance** (migration `20261218233000_stage3613_document_provenance`): nullable `Document.sourceArtifactId` + `sourceElementIdsJson`, mirroring the existing `branchOfArtifactId` precedent in the same model. Audit `canvas.convert_applied`.
- **Web** (`canvas-convert-dialog.tsx`): kind picker filtered by canvas type, selection-aware copy, rendered draft preview, Create opens the document tab.

## 3. Tests and gate

- **Unit/API:** registry mapping tests; API — preview carries documentType USER_STORIES + source ids + converted content; apply stamps `sourceArtifactId`/`sourceElementIdsJson` (captured update asserted); wrong-type conversion (FEATURE_LIST from USER_FLOW) → 400.
- **E2E** (`canvas-convert.spec.ts` first test): seeded user flow → Convert → preview shows converted text → Create → document list contains "Converted draft (fake AI)".

Gate (blueprint §17): generated artifacts preserve references to originating canvas elements — proven above (and asserted at the row level in API tests).

## 4. Honest deferrals

Node→Product Brain TASK/OPPORTUNITY entity creation deferred (documents are the primary output; entity creation needs its own consent UX). Conversion kinds are fixed-registry only — custom conversions await the template-variables follow-up from 3.6.7.
