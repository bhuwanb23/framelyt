# Stage 3.6.20 — Advanced Canvas UX (Implementation Plan)

Status: Implemented against §24 of `docs/plans/stage_3.6.md` (subphase 3.6.20), **lean subset** per locked decision — the shippable core of the blueprint list, with the double-click quick-add menu honestly deferred (§4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Partially adopted, on purpose. The blueprint list mixes high-value everyday affordances (snapping, align/distribute, search, focus mode, palette commands) with one expensive interaction (double-click radial quick-add) whose gesture conflicts with existing dblclick editing in both viewports. The lean subset ships the former completely and defers the latter rather than shipping a half-working menu.

## 2. Design

- **Snapping** (`snap.ts`, `snapDragOffset`): drag snapping to grid/elements with guides rendered by `canvas-snap-guides.tsx` in **both** viewports. Getting there required extracting the freeform viewport's interaction logic into the shared `useDiagramViewport` hook (`use-diagram-viewport.ts`) so structured and freeform share pan/zoom/drag behaviour instead of drifting.
- **Align/distribute**: `alignedPositions`/`distributedPositions` in shared, applied to the current selection from the selection bar.
- **Z-order**: by element array order (later = on top), with bring-forward/send-backward actions mutating that order — no separate z field to keep in sync.
- **Selection bar** (`CanvasSelectionBar`): floating action bar for the current selection. Bug found and fixed in E2E: the bar's container intercepted clicks meant for the inspector; the container is now `pointer-events-none` with only the bar itself interactive.
- **Search in canvas**: label match with cycling through hits, selection-only (see §4).
- **Focus/presentation modes**: chrome-collapsed focus view and a presentation mode for showing a diagram without editing affordances.
- **Quick-add (subset)**: via the Elements palette plus the `canvas.addNode` command (see §4 for the deferred dblclick menu).
- **Command palette**: `framelyt:canvas-action` commands registered in the registry — `canvas.history`, `canvas.comments`, `canvas.critique`, `canvas.export`, `canvas.addNode`, `canvas.layoutTree`, `canvas.layoutSwimlane`, `canvas.focus`, `canvas.present`.
- **Floating Ask-AI**: persistent entry point into the 3.6.9/3.6.10 AI panel from the canvas.

## 3. Tests and gate

- **Unit:** shared snap math (`snapDragOffset`), align/distribute position functions.
- **E2E:** `tests/e2e/canvas-ux.spec.ts` (snap guides during drag in both viewports, align/distribute, selection-bar actions not blocking the inspector, search cycling, focus/present toggles, palette commands, floating Ask-AI).

Gate (blueprint §24, lean subset): the everyday advanced-UX affordances work in both viewports and are reachable from the command palette — proven above; the dblclick menu is the recorded exception (§4).

## 4. Honest deferrals

**Double-click quick-add menu deferred** — dblclick already means "edit label" in both viewports; a context-style add menu needs its own gesture design and is not faked here. Quick-add ships via the Elements palette + `canvas.addNode`. Search-in-canvas is selection-only: cycling selects the next match but does not center/pan the viewport (centering deferred). No minimap-in-structured additions beyond what 3.6.4 left, no touch pinch (carried from 3.6.3).
