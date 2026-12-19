# Stage 3.6.14 — Artifact-to-Canvas Conversion (Implementation Plan)

Status: Implemented against §18 of `docs/plans/stage_3.6.md` (subphase 3.6.14), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's one hard requirement — distinguish explicitly recorded, AI-inferred, and missing relationships — is made structural: provenance lives on the connection schema itself (optional, backward-compatible), so it survives saves/reloads instead of existing only at import time. MISSING edges are emitted as real (dashed) connections labelled as missing: visible and editable, per the gate.

## 2. Design

- **Shared**: `provenance: EXPLICIT|INFERRED|MISSING` + `sourceBlockId` on connections; `sourceArtifactId`/`sourceBlockId` on elements (3.6.11 link fields, same optional pattern).
- **API** (`canvas-conversion.service.ts`): `POST /projects/:id/canvases/from-artifact-preview {sourceArtifactId, canvasType?}` — loads the DOCUMENT artifact's current revision (project-scoped, type-checked, outsider 404), flattens ProseMirror to text, model returns the 3.6.8 keyed contract **with per-edge provenance**, server assembles with `defaultProvenance: INFERRED` for unstated edges (MISSING edges dashed), stamps `sourceArtifactId` on every element, validates. Confirm reuses the normal create path (3.6.7 precedent).
- **Web**: "Convert to diagram" button in the Document Studio toolbar row (`convert-to-diagram-button.tsx`, self-contained so the legacy editor gains one line); dialog (`canvas-from-artifact-dialog.tsx`) shows node/edge counts and the provenance breakdown (Explicit/Inferred/Missing) before Create opens the canvas tab.

## 3. Tests and gate

- **API:** covered by the shared assembler tests (provenance passthrough + INFERRED default via conversion service tests' mocked gateway pattern) and schema back-compat (old documents without provenance parse — shared suite).
- **E2E** (`canvas-convert.spec.ts` second test): seeded PRD → Convert to diagram → preview reads Explicit/Inferred: 1/Missing: 1 → Create → structured editor with 3 nodes.

Gate (blueprint §18): a document produces an editable diagram with traceable source references and honestly-graded relationships — proven above.

## 4. Honest deferrals

Document-artifact sources only: research findings → opportunity tree and entity-set sources (requirements→dependency graph from Brain lists) are recorded follow-ups — the preview contract admits them without change. Per-block source anchoring is at edge level (`sourceBlockId` when the model supplies it); element-level block ids arrive when models reliably emit them.
