# Stage 3.6.15 — Canvas Versioning & Branching (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.6.md` (subphase 3.6.15), lean-complete per locked decision (restore is copy-forward; branches are duplicates with provenance, not a merge tree). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one deliberate simplification recorded honestly: history stays immutable. Restore never rewrites or deletes a revision — it copies an old document forward as a new revision — so audit and optimistic-concurrency rules from 3.6.2 hold unchanged. Branching likewise reuses the proven duplicate path instead of inventing a parallel branch store.

## 2. Design

- **Shared diff** (`packages/shared/src/canvas/diff.ts`, `diffCanvasDocuments`): pure element/connection diff between two canvas documents, reused by compare endpoints and the adopt-merge preview.
- **Restore** (`POST /canvases/:id/revisions/:version/restore`): copies the target revision's document forward as a new revision labelled `Restored from vN`, guarded by optimistic `expectedRevision` (stale writer → 409, same contract as normal saves).
- **Named snapshots** (`POST /canvases/:id/revisions/:version/label`): a revision gets a human label without altering its content.
- **Branches** (migration `20261219090000_stage3615_canvas_branches`): `Canvas.branchOfArtifactId`/`branchName` on the existing model, populated via `duplicateCanvas`; the original migration SQL declared no FK, so no users-table issue arose here. A branch is a first-class canvas artifact with recorded lineage.
- **Compare**: `GET /canvases/:id/revisions/:left/compare/:right` and `POST /canvases/compare` return the shared diff for a revision pair (history panel) or two supplied documents.
- **Adopt-merge preview**: builds a `VisualOperationBatch` from the diff — same-id elements become `UPDATE_ELEMENT` patches, new elements become `ADD_ELEMENT`, and connection ids are remapped with `randomUUID` on collision — then applies it through the existing 3.6.9 `ai-edit/apply` path, so merging inherits the same validation, revision and audit rules as AI edits. Nothing is applied without the preview being approved.
- **Web** (`canvas-history-panel.tsx`): revision list with labels, compare view, restore, label and adopt actions.

## 3. Tests and gate

- **Unit/API:** `canvas-history.service.test.ts` — 7 tests (restore copy-forward + label, stale `expectedRevision` 409, named snapshot labelling, branch provenance via duplicate, compare diff output, adopt-merge batch shape incl. connection-id remap on collision).
- **E2E:** covered by `tests/e2e/canvas-history.spec.ts` (history panel: label a revision, restore creates a new head, compare shows the diff).

Gate (blueprint §19): any prior version can be named, compared, restored and branched from without ever rewriting history — proven above.

## 4. Honest deferrals

No true branch-merge UI or three-way merge: adopt is a previewed operation batch applied through `ai-edit/apply` (conflicts surface as applier validation errors, not a merge editor). Branch lineage is one level of provenance (`branchOfArtifactId` + name), not a version graph; there is no branch deletion/archive lifecycle and no per-branch permissions.
