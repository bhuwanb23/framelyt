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

## As built — visual replacement wave (2026-12-31)

- Both overlays restyled to the prototype dialog chrome (`search_and_command.html`) but **kept as two separate overlays/mechanisms** (explicit decision — no merge): triggers, shortcuts, focus handling, and flows preserved verbatim (TopBar buttons, Ctrl+K, Ctrl+Shift+F, Esc).
- Global Search: dialog → rounded-2xl token card, query row is a token field, source filter chips (active = primary), selected hit = secondary-container, **Result preview pane** on `surface-container-low` with a token source-preview box, skeleton rows and error text tokenized.
- Command Palette: dialog was already tokenized in the IDE-shell wave (rounded-2xl, grouped sections, secondary-container selected row); this wave converged its remaining `var(--muted)`/inline footer styles to classes.
- Specs: smoke's global-search/command-palette tests + `document-workspace` palette flow green; `wave4-surfaces` covers Ctrl+Shift+F query→preview→Enter navigation and Ctrl+K filter→Enter run. Screenshots `wave4-{search,palette}-{light,dark}.png`.
