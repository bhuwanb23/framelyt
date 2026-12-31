# 16 — Presentations Studio (IDE section "Presentations") + Presentation Mode

_Source: `components/ide/presentations/*` (19 files) · root `presentations-workspace.tsx`_

## Purpose

AI-assisted deck studio: create decks (blank, from template, from a
document), edit slides on a canvas renderer, manage narrative,
evidence, visuals, speaker notes, comments, versions, sharing, and
export — then present fullscreen.

## Layout zones (`aria-label="Presentation studio"`)

1. **Slide navigator** (left, `aria-label="Slide navigator"`): deck
   picker ("Presentation deck", "New presentation title",
   "Presentation template", "Conversion document", "Source studio",
   "Source entity id"), slide search, slide thumbnails with
   move up / move down / duplicate / delete.
2. **Slide editor** (center, `aria-label="Slide editor"`): canvas
   renderer (`slide-renderer.tsx`, `visual-element-renderers.tsx`),
   focus-mode toggle, AI command palette button, source-preview
   toggle.
3. **Inspector** (right, `aria-label="Presentation inspector"`):
   theme picker ("Presentation theme"), AI edit instruction,
   speaker notes ("Speaker notes"), layer/evidence/narrative panels.
4. **Presenter panel** (bottom, `aria-label="Presenter panel"`):
   "Start presentation" → `presentation-mode.tsx` fullscreen.

## Component inventory (`components/ide/presentations/`)

| File                                      | Role                                                             |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `presentations-workspace.tsx`             | Studio shell (navigator/editor/inspector/presenter)              |
| `slide-editor.tsx` / `slide-renderer.tsx` | Slide editing surface + renderer                                 |
| `visual-element-renderers.tsx`            | Chart/visual element rendering                                   |
| `source-preview.tsx`                      | Source document preview (`aria-label="Source document preview"`) |
| `command-palette.tsx`                     | AI command palette ("AI command palette", instruction + Run)     |
| `narrative-outline-panel.tsx`             | Narrative/story outline                                          |
| `evidence-panel.tsx`                      | Evidence/citations per slide                                     |
| `layer-panel.tsx`                         | Slide layer stack                                                |
| `speaker-notes-panel.tsx`                 | Speaker notes                                                    |
| `comments-panel.tsx`                      | Slide comments                                                   |
| `history-panel.tsx`                       | Version history                                                  |
| `living-panel.tsx`                        | "Living deck" freshness (source-linked updates)                  |
| `ops-feed-panel.tsx`                      | Agent operations feed ("Agent operations", refresh)              |
| `quality-panel.tsx`                       | Deck quality checks                                              |
| `share-panel.tsx`                         | Sharing (public token links → doc 24)                            |
| `export-panel.tsx`                        | Export: format picker, Export deck, retry, download              |
| `presentation-mode.tsx`                   | Fullscreen presenter view                                        |

## Interactions & data

- Creation paths: blank, template skeleton (theme + slides
  instantiated server-side), convert-from-document, and analytics
  executive-summary drafts (doc 17 reports).
- AI edits via command palette instruction; generation/ops activity
  streams into the ops feed; living decks flag stale source content.
- Export is async with retry; downloads are token-scoped.

## States

- Empty deck: template gallery. Generating: ops-feed progress.
  Source drift: living-panel staleness badges.

## Redesign direction

- Editor chrome should feel like a pro slide tool: floating
  contextual toolbar over the canvas, thumbnail rail with
  drag-reorder, inspector as icon-tab rail (Design / Evidence /
  Notes / Layers). Presenter mode: clicker-friendly, notes +
  next-slide preview.
- Keep landmark labels (studio/navigator/editor/inspector/presenter).

## As built — visual replacement wave (2026-12-31)

- **Frame:** Slide navigator, Slide editor, and Presentation inspector
  are now token cards (surface-container backgrounds, outline-variant
  borders) flush in the three-column grid — deliberately margin-free:
  margin on grid children inside the scrollable grid shifted the slide
  stage geometry and broke drag precision (caught by
  `presentation-editor.spec.ts`, fixed by removing the margins).
- **Tokens:** workspace button/input style consts tokenized; 77
  `var(--muted)` styles → `--on-surface-variant`, 28 border vars →
  `--outline-variant`, `#dc2626` → `--error` (6), and selection chrome
  `#2563eb` → `var(--primary)` (6, including renderer/editor outlines
  and the new-shape default fill).
- Slide visual/data colors that encode deck content stay untouched;
  only studio chrome was tokenized.
