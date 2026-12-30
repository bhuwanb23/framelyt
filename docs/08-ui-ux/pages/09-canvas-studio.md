# 09 — Canvas Studio (explorer Canvas group → artifact tab)

_Source: `components/ide/canvas/*` (~30 files) · section tab is a placeholder; content opens via artifact tabs_

## Purpose

The visual thinking surface: freeform boards and structured diagrams
(flowcharts, user flows, journeys, architecture…) with live
collaboration, entity/product cards, and document embedding.

## Layout zones

- **Elements palette** (left): sections "Basic elements", "Advanced
  elements", "Product cards" (`elements-palette.tsx`).
- **Canvas surface** (center): `freeform-canvas.tsx` or
  `structured-diagram.tsx` (connection handles), snap guides,
  minimap, zoom controls, selection bar, peer cursors/selection rings.
- **Inspector** (right): selected element content/label editing
  (`canvas-inspector.tsx`).
- **Toolbar**: tools, add shape, grouping/convert
  (`canvas-toolbar.tsx`, `canvas-selection-bar.tsx`).

## Component inventory (`components/ide/canvas/`)

| Area         | Files                                                                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Studio shell | `canvas-studio.tsx`, `canvas-studio-dialogs.tsx`, `canvas-studio-status.tsx` (save state), `canvas-error-boundary.tsx`                                                        |
| Surfaces     | `freeform-canvas.tsx`, `structured-diagram.tsx`, `structured-handles.tsx`, `canvas-elements.tsx`, `canvas-connections.tsx`, `product-card.tsx`                                |
| Chrome       | `elements-palette.tsx`, `canvas-inspector.tsx`, `canvas-minimap.tsx`, `canvas-zoom-controls.tsx`, `canvas-snap-guides.tsx`, `canvas-selection-bar.tsx`, `canvas-toolbar.tsx`  |
| Panels       | `canvas-ai-panel.tsx`, `canvas-critique-panel.tsx`, `canvas-history-panel.tsx`, `canvas-comments-panel.tsx`                                                                   |
| Dialogs      | `template-gallery.tsx`, `canvas-from-artifact-dialog.tsx`, `canvas-ai-generate-dialog.tsx`, `canvas-convert-dialog.tsx`, `canvas-export-dialog.tsx`, `canvas-link-picker.tsx` |
| Embed        | `canvas-embed-button.tsx`, `canvas-embed-renderer.tsx` (embed elements into documents)                                                                                        |

## Interactions & data

- Client: `lib/api/canvas.ts`; realtime Yjs sync — edits, cursors,
  and selections propagate without reload.
- Presentation mode ("Exit presentation") fullscreens the canvas.
- Convert dialog switches freeform ↔ structured in place.
- Product cards render linked Product-Brain entities inline.

## States

- Empty canvas: template gallery prompt. Save status in studio
  status bar (saving/saved/error). Error boundary isolates canvas
  crashes from the shell.

## Redesign direction

- This is the most "designerly" surface: invest in a refined dark
  canvas chrome, floating toolbars with blur, consistent element
  shadows/handles, and a proper left palette with search. Minimap +
  zoom should share one control cluster. Keep every aria-label
  (palette sections are labelled) and keyboard behaviors.
- Template gallery → full-screen picker with live previews.

## As built — studios wave (2026-12-30)

- **Surface:** `.canvas-dot-grid` utility in globals.css (token
  radial-gradient dots) wraps freeform + structured surfaces.
- **Toolbar:** pill tool/view toggles (primary/secondary-container
  active), token plain buttons, type chip, search — inline styles
  replaced with tokens; every aria-label preserved.
- **Chrome cards:** elements palette aside, inspector, minimap, zoom
  cluster, and selection bar are token cards/pills; dialogs' blue
  primary buttons tokenized to `bg-primary text-on-primary`.
- **Elements:** hard-coded `#2563eb` selection strokes/fills switched
  to `var(--primary)` (9 spots) so selection renders in dark mode;
  sticky-note fill/text pair left as-is (logic-aware, not theme-blind).
- Verified by `tests/e2e/studios-redesign.spec.ts` + canvas-ide/smoke;
  screenshots `brag-output/work/studio-canvas-*.png`.
