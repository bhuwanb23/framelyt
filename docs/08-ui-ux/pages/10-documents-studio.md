# 10 — Documents Studio / Document Editor (explorer Documents group → artifact tab)

_Source: `components/ide/document/*` · rich-text (Tiptap) collaborative editor_

## Purpose

The writing surface for PRDs, specs, briefs, research reports and
every artifact carrying a Document row: collaborative rich text with
AI generation/editing, evidence, outline navigation, and export.

## Layout zones

1. **Editor toolbar** (`editor-toolbar.tsx`): marks, blocks, links,
   lists; find-and-replace bar; export-format picker; import-file
   control; keyboard-shortcuts dialog; save-status indicator
   (autosave, `save-status.tsx`).
2. **Document body**: `tiptap document-body` ProseMirror surface with
   live collaborator cursors; floating **selection toolbar**
   (`selection-toolbar.tsx`) on text selection.
3. **Document outline** (left rail, `document-outline.tsx`): heading
   tree (`aria-label="Document outline"`), click-to-scroll.
4. **Side panels**: Evidence panel; Document updates stream
   (collaborative/AI edits); AI suggestion accept flow with
   **side-by-side comparison**; **AI action** + instruction input.

## Component inventory (`components/ide/document/`)

| File                            | Role                                              |
| ------------------------------- | ------------------------------------------------- |
| `document-editor.tsx`           | Editor shell, sync, AI panels host                |
| `editor-toolbar.tsx`            | Formatting toolbar + find/replace + export/import |
| `document-outline.tsx`          | Heading outline rail                              |
| `selection-toolbar.tsx`         | Floating selection actions                        |
| `generate-document-dialog.tsx`  | AI generation from prompt/template                |
| `convert-to-diagram-button.tsx` | Document → canvas conversion entry                |
| `save-status.tsx`               | Autosave state indicator                          |

## Creation flow

"New document" in the explorer (doc 22): type picker (PRD, PRODUCT_BRIEF,
FEATURE_SPEC, TECHNICAL_SPEC, RESEARCH_REPORT, …) + template picker
with preview → artifact + Document row → this editor. Branches
duplicate the document (no auto-merge).

## Interactions & data

- Clients: `lib/api/documents.ts` (+ realtime doc sync, Yjs).
- Comments anchor to block ids; evidence panel cites Product-Brain
  entities; AI edits arrive as suggestions requiring accept.
- Export formats via the toolbar picker; import accepts files into
  the same block model.

## States

- Empty document: template starter content. Save states: idle /
  saving / saved / error (retry). Suggestion pending vs applied.

## Redesign direction

- Reading-first typography (measure, line-height), collapsible
  outline, floating selection toolbar with blur. AI suggestions as
  inline diffs with accept/reject micro-controls instead of a
  separate compare page where possible.
- Keep `document-body` test hook, outline landmark, and per-block
  comment anchoring intact.

## As built — visual replacement wave (2026-12-31)

- **Toolbar card:** the formatting toolbar is now the prototype's floating
  card (`rounded-xl border-outline-variant bg-surface-container-lowest`);
  buttons are token chips with secondary-container active states. All
  aria-labels and Tiptap behavior unchanged.
- **Outline aside:** token card with level-indent preserved; the editor
  surface itself is a `surface-container-lowest` card (the Tiptap content
  area is untouched).
- **Selection toolbar:** primary pill (`bg-primary text-on-primary`)
  instead of the old neutral bubble.
- **Token sweep:** 75 `rounded border` surfaces gained
  `border-outline-variant`, 45 inline `borderColor: var(--border)` styles
  were removed, error text/buttons/badges moved to `error` /
  `warning-container` tokens, and the generate dialog + save status are
  fully tokenized. No editor logic, extensions, or selector contracts
  changed.
