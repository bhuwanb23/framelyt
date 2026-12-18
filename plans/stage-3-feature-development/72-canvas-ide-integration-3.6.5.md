# Stage 3.6.5 — Canvas IDE Integration (Implementation Plan)

Status: Implemented against §7.5 of `docs/plans/stage_3.6.md` (subphase 3.6.5), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The registry/renderTab slice landed early in 3.6.3 (mounting requirement); this subphase completes the integration surface: Explorer creation, palette commands, sidebar routing. One audit catch: the Explorer's Canvas group listed only `CANVAS` artifacts — `DIAGRAM` artifacts (structured canvases) appeared nowhere. Fixed as part of this subphase.

## 2. Design

- **Explorer creation** (`canvas-create-menu.tsx`, 145): "New canvas" (FREEFORM preset) and "New diagram" (FLOWCHART preset) buttons beside "New document", opening a title + canvas-type picker form (all ten `canvasTypeSchema` values) that creates through the validated 3.6.2 endpoint, then bumps data and opens the artifact tab (same pattern as document creation). Canvas group now includes `DIAGRAM` artifacts; creation auto-expands the group.
- **Explorer duplicate:** canvas rows duplicate through the canvas API (`listCanvases` resolve → `duplicateCanvas`) so the copy owns a Canvas row; the generic artifact copy would have orphaned it (studio would report "not a canvas").
- **Sidebar:** the Canvas feature entry still opens its section tab, and additionally reveals the Explorer canvas section (`framelyt:reveal-canvas-section` → expand group + scroll header into view).
- **Command palette** (mirrors the 3.4.4 document pattern): static `canvas.create` / `canvas.create-diagram` / `canvas.save` (available only when a canvas tab is active); per-canvas dynamic `canvas.open` / `canvas.rename` / `canvas.duplicate` under the Canvas category; canvases excluded from the generic artifact-open commands. PaletteContext gains `canvases` + four handlers implemented in `command-palette.tsx` (create via canvas client, rename via prompt → resolve canvasId → `updateCanvas`, duplicate via resolve → `duplicateCanvas`, save via a `framelyt:canvas-save` event carrying the artifact id).
- **Studio save flush:** autosave extracted into one `performSave` path (debounce timer and the save event both call it); a `savingRef` lock prevents double-flights, and a mid-flight change keeps `dirty` set via snapshot comparison so it saves as the next revision instead of being clobbered. The event is artifact-scoped so split-view twins never cross-save.
- **Registry split:** `buildDynamicCommands` moved to `registry-dynamic.ts` (140) to hold `registry.ts` at 302 lines after the canvas additions.

## 3. Tests and gate

`tests/e2e/canvas-ide.spec.ts`: create a diagram and a freeform canvas entirely from the Explorer form (type presets asserted) → both open as tabs → tab switching shows structured vs freeform studios → Ctrl+K palette `canvas.create` opens a third canvas tab → sidebar Canvas nav re-expands a collapsed Canvas group → page reload restores all tabs and the active studio. Freeform + diagram specs re-run green after the save-path refactor. Web typecheck + ESLint green.

Gate (blueprint §7.5): create from Explorer, two canvases in tabs, switch, reload, resume — proven above.

## 4. Honest deferrals

No AI Assistant / Activity Center / Global Search integration (3.6.8–3.6.10 / 3.6.20, as planned). Explorer file itself remains ~795 lines (739 pre-existing; this subphase's additions live in `canvas-create-menu.tsx` and small anchored blocks) — a full Explorer split is recorded here as the extraction debt, same accepted-deferral shape as the 3.5 research-workspace split; the canvas-specific logic added in this stage is fully in ≤400-line modules. Template-based creation from the Explorer form arrives with the gallery in 3.6.7 (same form, template picker slot).
