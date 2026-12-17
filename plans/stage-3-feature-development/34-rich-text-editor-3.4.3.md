# Stage 3.4.3 — Rich-Text Editor Foundation (Implementation Plan)

Status: Implemented against §7 of `docs/plans/stage_3.4.md` (subphase
3.4.3). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Tiptap (user-confirmed) fits the existing shell: editors stay
mounted per tab, dirty state already reports to IdeContext, and the
generic editor's save/conflict semantics port directly. Two real bugs
found by the E2E and fixed in the editor: Enter-splitting a block
inherits its `attrs.id` in ProseMirror (duplicate block ids on save —
editor now dedupes before serializing), and the slash suggestion query
cannot contain spaces (default `allowSpaces=false`), which the test
now respects.

## 2. Requirements

Professional responsive editor: headings, paragraphs, bold/italic/
underline, bullet/numbered lists, checklists, links, blockquotes, HR;
tables, code blocks, callouts, images, nested lists, alignment, outline/
TOC; shortcuts, undo/redo, slash menu, bubble toolbar, autosave,
unsaved indicators; component structure DocumentEditor/EditorToolbar/
EditorContent/BlockMenu/SelectionToolbar/DocumentOutline/
ReferenceRenderer/SaveStatus/EditorStatus; revision-aware autosave with
conflict detection (never silent overwrite). Gate: create/edit/reload
without data loss.

## 3. Implemented

- Deps: `@tiptap/react` + `starter-kit` + table/task-list/text-align/
  placeholder/image extensions + `@tiptap/suggestion` + `@tiptap/core`
  (v3.35.2) in `apps/web`.
- `apps/web/src/components/ide/document/`:
  - `tiptap-extensions.ts` — `BlockIdExtension` (global `id` attribute
    rendered as `data-block-id` on block nodes so ids survive
    round-trips), `ensureBlockIds()` (fills missing **and duplicate**
    ids in one transaction before save), `SlashMenu` (v3 plugin-factory
    wrapped in an Extension: "/"+query popup, arrows/Enter/mouse,
    10 block types incl. table).
  - `editor-toolbar.tsx` — H1–H3, bold/italic/underline, bullets,
    numbered, checklist, quote, code, link (prompt URL), table insert,
    image (prompt URL), alignment. Note: callout node type exists in
    the server schema but has no editor UI yet (later subphase).
  - `selection-toolbar.tsx` — BubbleMenu (`@tiptap/react/menus`) for
    selection formatting.
  - `document-outline.tsx` — heading outline from the live doc;
    click scrolls + places cursor.
  - `save-status.tsx` — Saved/Unsaved/Saving/Conflict/Failed line.
  - `document-editor.tsx` — loads `GET /documents/:id`, title input,
    debounced revision-aware autosave (`PATCH /documents/:id` with
    expectedVersion), Ctrl+S via IdeContext saveRequests,
    save-and-close support, dirty-tab reporting, beforeunload warning,
    409 conflict banner (Refresh discards local, Keep editing retries),
    archived read-only state, discard-to-snapshot.
- Registry wiring: `editor-area.tsx` routes artifacts that have a
  Document row (via new `useDocuments` hook) to `DocumentEditor`;
  everything else keeps the generic editor. All artifact tabs stay
  mounted as before.
- CSS: `.tiptap.document-body` prose styling in `globals.css`.
- Tests: E2E `document-editor.spec.ts` — API-seeded PRD opened from
  explorer, type + bold-all + slash heading + table insert, autosave
  settles to Saved, reload recovers content, external version bump +
  local edit + Ctrl+S → conflict banner with local text preserved.

Web lint: 0 errors, back to the 9-warning baseline (one unused
eslint-disable in the new editor removed).
