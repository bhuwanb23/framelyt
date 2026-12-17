# Stage 3.4.4 — IDE Workspace Integration (Implementation Plan)

Status: Implemented against §8 of `docs/plans/stage_3.4.md` (subphase
3.4.4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with two corrections from reality:

- Creation today is palette-only (explorer has no create button), so
  3.4.4 adds the explorer "New document" flow the plan asks for rather
  than only wiring palette commands.
- Explorer archive/restore goes through artifact endpoints, which left
  `Document.status` stale (archived docs would still open editable).
  Fixed server-side in `ArtifactsService` (see §3) instead of routing
  the explorer through document endpoints.

## 2. Requirements

Explorer create (type picker, PRD/CUSTOM default) opening a tab;
duplicate copies metadata; rename/pin via existing artifact actions;
breadcrumbs `Project / Documents / <title>`; palette commands
`document.create/open/rename/duplicate/save/showHistory/askAI/export`
(export honestly stubbed to 3.4.17); documents findable in search.
Gate: open/edit/save/navigate documents entirely inside the IDE.

## 3. Implemented

- **Explorer** (`project-explorer.tsx`): type select (all 13
  `documentTypeSchema` values, PRD default) + "New document" button →
  `POST /projects/:id/documents` → opens tab. Duplicate routes document
  rows to `POST /documents/:id/duplicate` (copy gets a Document row,
  opens in rich editor, lands as "… (copy)"); plain artifacts keep the
  artifact duplicate. Rename/pin/archive/restore unchanged (title and
  status sync below).
- **Status sync** (`artifacts.service.ts`): `archiveArtifact` sets a
  linked Document row to ARCHIVED; `restoreArtifactStatus` sets it back
  to DRAFT (updateMany — no-op for plain artifacts).
- **Breadcrumb** (`top-bar.tsx`): active document tab renders
  Workspace / Project / **Documents** / Title.
- **Palette** (`commands/registry.ts` + `command-palette.tsx`):
  `document.create` (PRD) and `document.create-custom` replace the old
  generic `doc.create`; per-document `document.open/rename/duplicate/
showHistory/export` (documents no longer also listed under
  `artifact.open`); active-tab `document.save` (Ctrl+S request) and
  `document.askAI` (opens AI panel + focuses chat). Rename uses a
  prompt (minimal, honest). Export/showHistory dispatch window events
  the `DocumentEditor` handles: export shows "arrives in 3.4.17";
  history opens the new dialog.
- **History dialog** (`document-editor.tsx`): History button + palette
  event → dialog listing `GET /artifacts/:id/versions` (current marked)
  with per-version Restore (`POST /artifacts/:id/restore`, copies the
  revision forward, then reloads the document). Export notice state
  added. Title-changing saves now bump `dataVersion` so the explorer
  list refreshes immediately.
- **Registry label**: generic DOCUMENT artifacts now read "Plain-text
  document. Use New document in the explorer for the rich-text editor."
- **Search**: global search already has an Artifacts kind over the same
  artifact index documents live in; explorer search asserted in E2E.

## 4. Verification

- API: new `it("Subphase 3.4.4: …")` — archive → Document ARCHIVED,
  restore-status → Document DRAFT, plain artifacts unaffected. Full
  suite 41/41 (one flaky failure on first full run, green on two
  reruns). API lint clean.
- E2E `document-workspace.spec.ts` (serial, `--workers=1`): explorer
  create PRD → rich tab + Documents breadcrumb → rename + type +
  autosave → explorer search → palette open + palette save →
  duplicate opens rich copy with body text → archive hides row →
  Show archived → restore. Adjacent `document-editor.spec.ts` re-run
  green.
- Web typecheck clean; source lint 0 errors / 8 warnings (full-tree
  lint also hits 2 `react/display-name` errors inside `.next` build
  output because the flat eslint config has no `.next` ignore and the
  config file is hook-protected — pre-existing environment artifact,
  not source).

## 5. Known seams for later subphases

- Tab titles are fixed at open (pre-existing shell behavior): renaming
  inside the editor updates explorer/breadcrumb-after-reload, but the
  open tab's label stays stale until reload. Same for the generic
  editor today.
- `document.export` is a notice stub until 3.4.17; history restore is
  the simple copy-forward restore (richer version UI is 3.4.12).
- Callout block UI, templates (3.4.5), AI generation (3.4.6) untouched.
