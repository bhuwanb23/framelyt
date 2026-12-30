# 20 — Global Search & Command Palette (Ctrl+Shift+F / Ctrl+K)

_Sources: `components/ide/search/global-search.tsx` · `commands/command-palette.tsx` · TopBar buttons_

## Purpose

Keyboard-first wayfinding across the whole workspace: search finds
things, the palette does things. Together they are the fastest path
between any two surfaces (doc 05 diagram).

## Global search (Ctrl+Shift+F)

- Opens a modal search over workspace content: projects, entities,
  knowledge hits.
- **Result preview pane**: selected hit's title + source shown before
  committing.
- Enter opens the hit; cross-project hits route to the owning
  project and **auto-open the tab on arrival**.
- TopBar "Search" button (`aria-label="Search. Open global search"`)
  opens the same surface.

## Command palette (Ctrl+K)

- Dynamic command list built from live data: open / create /
  duplicate / rename artifacts, documents, canvases, entities;
  jump between tabs and projects; focus the chat composer.
- Keyboard-navigable with `aria-activedescendant`; Esc closes.
- TopBar "Commands" button (`aria-label="Commands. Open command palette"`).

## Related palette

- Presentations AI command palette (`presentations/command-palette.tsx`):
  scoped natural-language slide commands ("AI command palette",
  instruction input, Run) — distinct from the global palette.

## Data

- Search: `lib/api/search.ts` (+ context hooks). Palette: IDE session
  state + artifacts/documents/entities hooks (doc 05 §9 map).

## States

- Empty query: recents/suggestions. No hits: explicit empty state.
  Loading: debounced list with pending indicator.

## Redesign direction

- One unified overlay with two modes (Search / Commands) sharing
  fuzzy ranking, grouped results (Projects · Entities · Artifacts ·
  Actions), and rich previews (entity mini-card, doc snippet).
  Shortcut hints on every row. Keep TopBar button labels; they are
  test anchors.
