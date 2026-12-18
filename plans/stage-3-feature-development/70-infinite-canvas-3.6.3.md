# Stage 3.6.3 — Infinite Canvas Foundation (Implementation Plan)

Status: Implemented against §7.3 of `docs/plans/stage_3.6.md` (subphase 3.6.3), lean-complete per locked decision (custom SVG renderer behind the 3.6.1 adapter contracts — no tldraw/React Flow). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The freeform engine is one concern-per-file inside `apps/web/src/components/ide/canvas/`, mutating the shared `CanvasDocument` (3.6.1) through the studio store — the same document the structured renderer (3.6.4) will edit, so no second state model exists. Renderer swap stays possible: `FREEFORM_SVG` is the adapter the registry resolves today; `TLDRAW` remains a reserved name.

## 2. Design

- **`canvas-studio.tsx` (359):** shell. Resolves the canvas row from `artifactId` via the 3.6.2 client, owns document + revision + undo/redo stacks (JSON snapshots, cap 50) + dirty flag, debounced (1200 ms) autosave with client-side `validateCanvasDocument` pre-check and `expectedRevision` handling (409 → visible conflict notice, never silent overwrite). Toolbar: Select/Draw/Connect tools, spawn buttons (sticky/text/shape/frame), Undo/Redo, Duplicate. Save status is a single live region.
- **`freeform-canvas.tsx` (389):** viewport transform (pan, wheel zoom-to-cursor 0.1–4×, fit-to-content, floating zoom controls with % readout), pointer interactions (element drag committed once on pointer-up so undo is one step, shift-marquee + shift/meta multi-select, draw tool collecting world points into a relative-point `draw` element, click-click connect with dashed preview), connections rendered border-trimmed (STRAIGHT/CURVED/ELBOW, dash/arrowhead variants), minimap (below). Keyboard via `use-canvas-shortcuts.ts` (98): Delete, Ctrl+C/V (fresh ids, +24 offset), Ctrl+Z/Y, arrow nudge (Shift = 10px).
- **`canvas-elements.tsx` (399):** per-type SVG renderers (sticky with wrapped text, text, shapes with labels, draw polylines, image with load-failure fallback, frame chrome, product-card snapshot bands, structured nodes). Every visual child is `pointer-events:none`; an invisible hit rect on the group owns pointer events — **a real bug caught by E2E**: without the hit rect, drag/connect silently never fired (events fell through to the background, panning instead). Elements are keyboard-focusable (`role=button`, labelled) with a dashed selection ring.
- **`canvas-connections.tsx` (143, extracted during 3.6.3):** border-point geometry + `connectionPath` + `ConnectionLayer` (connections + arrow markers + connect preview), shared with 3.6.4.
- **`canvas-minimap.tsx` (103):** scaled element rects + viewport rect; click-to-jump.
- **`canvas-inspector.tsx` (118, extracted during 3.6.3):** single-selection content editor (sticky/text text, shape/node label, frame title) + Delete.
- **IDE wiring (minimal slice of 3.6.5, needed to mount):** `EditorKind` gains `"canvas"`; `CANVAS`/`DIAGRAM` map to it; `editor-area.tsx` renderTab delegates to `CanvasStudio`. Explorer/commands/session polish proper is 3.6.5.

## 3. Tests and gate

`tests/e2e/canvas-freeform.spec.ts` (1 test, Playwright): register → workspace/project via API → create canvas via API → open from Explorer → add sticky + shape → freehand draw → keyboard-nudge shape clear → connect sticky→shape → autosave converges ("Saved revision N") → page reload → studio restores → sticky/shape/draw/connection all present. Web typecheck + ESLint green; all canvas files ≤ 400 lines.

Gate (blueprint §7.3): brainstorm (stickies + shapes + freehand + connector) → save → reload → continue editing with nothing lost — proven by the spec above.

## 4. Honest deferrals

No structured editing (3.6.4 renders `node` elements on this same store). No Explorer create actions/commands (3.6.5 — the registry/renderTab slice here is only what mounting requires). Palette breadth, product-card live data, and connector-style editing are 3.6.6 (cards already render stored snapshots). Image elements render from URL with a failure fallback; upload/storage is not in this stage. Pinch-zoom is wheel/trackpad only (touch pinch = 3.6.20 hardening territory). Alignment/distribution helpers beyond nudge are deferred with the palette (3.6.6).
