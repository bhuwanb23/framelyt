# Stage 3.6.6 — Visual Elements & Components (Implementation Plan)

Status: Implemented against §7.6 of `docs/plans/stage_3.6.md` (subphase 3.6.6), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The palette is a studio-owned panel; placement (click-to-place and drag-into-canvas) funnels into the one spawn path both viewports share, so freeform and structured canvases accept identical elements. Product cards render placement snapshots only — no live Brain reads (3.6.11).

## 2. Design

- **`elements-palette.tsx` (159):** BASIC (rectangle, rounded rectangle, ellipse, diamond, sticky, text, image), ADVANCED (frame, swimlane-as-titled-frame, table-as-text-grid-lite), PRODUCT CARDS (all nine entity types). Every entry is click-to-place AND HTML5-draggable, carrying a JSON `PaletteSpec` (type/shape/entityType/title/table) under `application/x-canvas-palette`.
- **Drop handling (`usePaletteDrop`):** both viewports accept palette drops and convert the drop point to world coordinates with their own transform; the studio then spawns at that exact position. Drag dispatch in tests goes through real `DragEvent`s.
- **Spawn construction (`spawn-element.ts`):** pure builder per spec — shape kinds/labels, image placeholder URL (valid per schema; load-failure fallback renders), swimlane/table variants, node port defaults, and product-card snapshots (requirement cards seed `PROPOSED`/`HIGH`; others `DRAFT`/`MEDIUM`).
- **Product cards (`product-card.tsx`, extracted from canvas-elements):** per-type accent band, evidence dot (filled when a version/linked count exists), status chip with per-status styling, priority + owner lines, linked-count placeholder — all from the stored snapshot. Inspector gains snapshot fields (title/status/priority) editable on the card.
- **Connectors as first-class citizens:** both viewports render invisible wide hit-paths (`EdgeHitPaths`) for selection; `ConnectionLayer` highlights the selected connector; the inspector's connector editor edits label, style (solid/dashed), routing (straight/curved/elbow), and start/end arrowheads, and deletes the connector. Structured selection is now studio-controlled (shared with the inspector) while its inline double-click label editing remains.
- **Accessibility:** elements already carried `role=button` + labels + tabIndex; this subphase adds a visible `:focus-visible` ring (`.canvas-element` class) and labelled palette/inspector controls throughout. The palette toggle lives in the toolbar (`Elements palette`, `aria-pressed`).
- Zoom controls extracted to `canvas-zoom-controls.tsx` (shared by both viewports) to hold the 400-line rule after the palette additions.

## 3. Tests and gate

`tests/e2e/canvas-elements.spec.ts`: open palette → place sticky + rectangle → close palette, keyboard-separate, connect → select connector and restyle (dashed/elbow asserted on the rendered path) → place ellipse/diamond/text/image/frame/swimlane/table → place requirement card (snapshot `PROPOSED`/`HIGH` visible) → edit snapshot status to `APPROVED` in the inspector → HTML5-drag an ellipse into the canvas → autosave → reload → card status, dashed connector, and all element counts survive. All four canvas specs green together; web typecheck + ESLint green; every touched file ≤ 400 lines.

Gate (blueprint §7.6): every palette element places, edits, persists, reloads; requirement card shows snapshot status/priority after reload — proven above.

## 4. Honest deferrals

No live Brain sync for cards (3.6.11 — snapshots are static copies by design, editable locally). No card-type picker from real entities (placement is by card type; linking a specific entity arrives with 3.6.11). Image placement uses a placeholder URL — upload/storage is out of stage scope. Table is text-grid-lite (pipe-delimited text), not a cell-addressable grid — a real table element needs a schema decision deferred past this stage. Shape styling beyond spawn defaults (fill/stroke editing) remains inspector future work; connector styling (the 3.6.6 gate item) is fully covered.
