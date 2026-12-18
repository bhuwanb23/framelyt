# Stage 3.4.18 — Advanced Editing Experience, lean-complete cut (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.4.md` (subphase
3.4.18), lean-complete per locked decision. Tracker:
`docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with one correction found during implementation: explorer
recents and cross-document title search already existed (RECENT FILES

- SEARCH RESULTS over artifacts/entities, opening documents directly
  in the rich editor), so 3.4.18 adds only a documents-only recents row
  rather than rebuilding them. Everything else shipped as planned.

## 2. Requirements

Find & replace; focus/distraction-free mode; recent documents +
cross-document search entry; minimal table bubble controls; smart
paste; keyboard-shortcuts audit + help; lean Document Branches
(duplicate-backed, read-only compare, no automatic merge).

## 3. Implemented

- **Find & replace** (`SearchExtension` in `tiptap-extensions.ts`,
  PM decorations `.doc-find-match`/`.doc-find-current`, commands
  `setSearchQuery`/`findNext`/`findPrevious`) + Find/Replace bar
  (Ctrl+H, count, Previous/Next/Replace/Replace all). Replace runs
  through transactions so block ids survive; autosave persists it.
- **Focus mode**: toggle hides the formatting toolbar and outline
  (view-only state, not persisted per document).
- **Explorer**: new RECENT DOCUMENTS row (documents only, `updatedAt`
  desc, top 5) above the existing RECENT FILES; existing search box
  already matches document titles project-wide and opens them.
- **Table bubble controls** (`selection-toolbar.tsx`): when the
  cursor is inside a table, +Row/+Col/−Row/−Col/Del table via
  existing Tiptap table commands; BubbleMenu `shouldShow` extended
  so table controls appear with an empty selection too.
- **Smart paste** (`editorProps.handlePaste`): pasted URL onto a
  non-empty selection becomes a link mark; multi-line plain text
  (no HTML flavor) becomes separate paragraphs; else default.
- **Shortcuts dialog**: static honest listing of the bindings that
  actually exist (Ctrl+S, Ctrl+H, `/`, Ctrl+B/I/U, undo/redo, Ctrl+A).
- **Document Branches (lean)**: migration
  `20261217170000_stage3418_document_branches` adds nullable
  `branchOfArtifactId`/`branchName` (+ index) to Document. Shared
  contracts: `createDocumentBranchRequestSchema`,
  `documentBranchSchema`, `documentBranchCompareSchema`.
  `POST /documents/:id/branch` (member+) duplicates via the existing
  duplicate path and stamps lineage, audits `document.branch_created`;
  `GET /documents/:id/branches`; `GET .../branches/:branchId/compare`
  returns a read-only `diffProseMirrorBlocks` diff of the two heads.
  Editor Branches panel: name input + New branch, list, Compare →
  differing blocks listed. Apply-back = existing suggest-edit
  pipeline; **no automatic merge** (stated in the panel copy).

## 4. Explicitly deferred (honest)

- Block dragging reorder UI.
- Side-by-side research pane.
- Persistent scroll positions.
- AI section alternatives beyond existing generate-section.
- Automatic branch merge (by design in this cut).

## 5. Verification

- API `Subphase 3.4.18` test: member creates branch (stamped
  `branchName`/`branchOfArtifactId`, distinct artifact), list contains
  it, outsider list → 404, viewer create → 403; branch edited through
  the normal update pipeline; compare shows the `modified` block with
  before/after text; non-branch id → 404, outsider compare → 404.
- E2E (`document-export-advanced.spec.ts` second test): find shows
  "1 of 2" + 2 highlighted matches; Replace all rewrites
  `alpha alpha gamma` → `beta beta gamma`, autosave confirmed via API
  poll, survives reload/reopen; Focus mode hides the Heading-1
  toolbar button and restores it; branch created in UI, edited via
  API, Compare panel shows the modified block (before/after text).
