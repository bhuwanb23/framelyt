# Stage 3.6.9 — AI Canvas Editing (Implementation Plan)

Status: Implemented against §13 of `docs/plans/stage_3.6.md` (subphase 3.6.9), lean-complete per locked decision (preview → approve → apply). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and prepared for by 3.6.1: `VisualOperationBatch { baseRevision, operations }` already locked the wire shape. This subphase adds the missing half — a pure applier — and the preview/apply routes around it. The blueprint's safety list (validate ids, validate schemas, check base revision, preview, approval for protected artifacts) maps to: applier id/schema checks, 409 on stale baseRevision at bothpreview and apply, humanized op preview, and member-role gating (full `ApprovalRequest` workflow deferred — see §4).

## 2. Design

- **Applier** (`packages/shared/src/canvas/apply-operations.ts`, pure): applies ADD/REMOVE/UPDATE/MOVE/CONNECT/DISCONNECT/GROUP/UNGROUP/SET_LAYOUT/LINK_ENTITY to a deep copy in order; rejects unknown ids, duplicate adds, id-changing patches, and schema-breaking merges (per-type content re-validated via `canvasElementSchema`); finishes with full `validateCanvasDocument`. Throws `CanvasOperationError` (API maps to 400, nothing persisted). `describeVisualOperation` renders humanized preview lines.
- **API** (`canvas-ai.service.ts`): `POST /canvases/:id/ai-edit-preview {prompt, baseRevision}` — 409 on stale revision, compact document summary + prompt to the model, output parsed against `aiEditOutputSchema`, applied to a copy, graph-validated, returned as `{operations, summary, assumptions, previewDocument, baseRevision}`. `POST /canvases/:id/ai-edit/apply {batch}` re-checks baseRevision, re-applies server-side, and saves via the normal revision path with label `"AI edit"` plus audit of op kinds (provenance preserved). Member role required on both.
- **Web** (`canvas-ai-panel.tsx`): prompt box + blueprint-example presets → op preview list → Apply/Reject; Apply reloads document + revision in the studio and clears autosave debt.

## 3. Tests and gate

- **Unit:** shared applier tests (add/update/connect leaves unrelated elements byte-identical; unknown id, duplicate add, and bad patch rejected; group/ungroup/link semantics). API tests: preview persists nothing, apply saves exactly one revision with `expectedRevision`; stale baseRevision → 409 on preview and apply with zero saves.
- **E2E** (`canvas-ai.spec.ts`): "Clarify the first step" → ops preview → Apply → node count 6→7 with the AI-added step visible.

Gate (blueprint §13): AI modifies a diagram without replacing the entire canvas or destroying unrelated elements — proven above.

## 4. Honest deferrals

No diff visualisation on the canvas itself (op list + summary only); no `ApprovalRequest` integration for protected artifacts (preview/approve in-panel is the lean safety model; canvases have no APPROVED status today). Streaming edits deferred with 3.6.8.
