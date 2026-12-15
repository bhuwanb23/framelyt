# Subphase 3.1.8 — Layout Management

Status: **Done. Validated Dec 15, 2026.**
Date: Dec 15, 2026. Prerequisite: 3.1.7 Global Search done.

## Scope

- Resizable panels with drag handles: left sidebar, right AI panel, bottom panel, split editor pane.
- Collapsible panels: sidebar, AI panel, and bottom panel already toggle (Ctrl+B, push button, Ctrl+J / Close button). Keep. Add collapse-all and fullscreen editor that hide them too.
- Fullscreen editor mode: hides sidebar, AI panel, and bottom panel. Toggle by button in the tab bar area and Ctrl+Shift+E? No — use a new `fullscreenOpen` session flag and a visible button. Editors stay mounted, so no state is lost.
- Reset layout: one button restores default sizes and panel open states.
- Remember panel widths: save in `localStorage` under one versioned key per workspace `framelyt-layout-3-1-8:<workspaceId>`. Same pattern as theme. Bad saved data falls back to defaults.
- Responsive adaptation: on narrow screens panels collapse instead of forcing horizontal scroll. Sidebar is hidden below md (existing rule). AI panel is hidden below lg (existing rule). Resize handles must never let the center editor go under 480 px; when the window is too narrow, the handle clamps so the editor keeps 480 px or the panels hide by the existing breakpoint rules.
- Split editor layout: the existing split pane (w-96) becomes resizable with the same handle pattern. It is inside the editor area.
- Keyboard access: handles are focusable separators. Arrow keys move them (left/right for vertical panels, up/down for the bottom panel). Overview anticipated this in 3.1.11; doing it here because resize without keyboard access is not usable.

## Decisions

- Defaults (starting design values, not rigid): left sidebar 260 px, right AI panel 360 px, bottom panel 220 px, split pane 420 px. Minimum center editor 480 px. Panel minimums: sidebar 200, AI panel 280, bottom panel 140, split pane 280. Panel maximums: sidebar 480, AI panel 640, bottom panel 480 (height), split pane 720.
- New files: `apps/web/src/components/ide/shell/panel-resize-handle.tsx` (one handle component) and `apps/web/src/features/ide/hooks/use-ide-layout.ts` (sizes state + localStorage + clamp helpers). No new library.
- Sizes live outside `IdeContext`? No. Sizes are layout state; put them in the layout hook used by `IdeShell` and pass down. But `BottomPanel` and split pane in `EditorArea` need values too. Options: add sizes to `IdeSession` in `ide-context.tsx` with setters, persisted by the provider. That is cleaner: one state home, same pattern as other session fields. Use that.
  - `IdeSession` gains: `sidebarWidth`, `aiPanelWidth`, `bottomHeight`, `splitWidth`, `fullscreenOpen`. Setters: `setSidebarWidth`, `setAiPanelWidth`, `setBottomHeight`, `setSplitWidth`, `toggleFullscreen`, `resetLayout`.
  - Persistence: `IdeProvider` saves the five fields to localStorage on change and loads on mount (per workspace key `framelyt-layout-3-1-8:<workspaceId>`). Validate numbers with clamps; ignore bad data. This is layout only, not the full 3.1.9 session (tabs, project, chat mode stay for 3.1.9).
- Handle behavior: pointer down starts a drag; pointer move updates the size live; pointer up ends the drag. During drag, set `cursor` on the body and `user-select: none` so text does not select. Keyboard: Arrow keys step 16 px, Shift+Arrow steps 48 px. Double-click a handle resets that panel to its default.
- Clamp rule: when resizing, keep the center at 480 px minimum. The handle handler needs the shell width. Compute from `window.innerWidth` minus the other fixed panels (top bar is full width, ignore). If the computed size would break the 480 px center minimum, clamp at the value that keeps 480 px. At very narrow widths the existing breakpoint rules hide panels anyway.
- Fullscreen: `fullscreenOpen=true` hides sidebar, AI panel, bottom panel, and the split pane stays? Split is part of the editor, so it stays. Top bar and status bar stay (needed for navigation and save state). Exit button in the editor area header row next to the tab bar, plus Esc exits. Editors stay mounted: hiding with CSS, never unmounting.
- Reset layout button: in the TopBar next to the AI panel button. Resets sizes to defaults and open states to sidebar open, AI panel open, bottom closed, fullscreen off. It does not touch tabs or chat mode.
- Commands: add palette commands "Reset layout", "Toggle fullscreen editor" via existing registry handlers. Palette ctx needs `resetLayout` and `toggleFullscreen` added.
- Bottom panel: today the content area is `max-h-56`. Change to a fixed height from `bottomHeight` with its own scroll. The resize handle sits on top of the bottom panel. When closed, no handle.
- Sidebar at <=md: hidden today (`max-md:hidden`). Keep. The resize handle renders only when the sidebar renders (desktop). Same for AI panel below lg.
- No backend change. No new tables. No new library.

## Acceptance

- Drag the sidebar handle: sidebar grows and shrinks; the center editor shrinks but never below 480 px.
- Drag the AI panel handle and the bottom panel handle: same, with their minimums kept.
- Keyboard: focus a handle, arrow keys resize; double-click resets that panel.
- Reload the page: sizes come back (same browser, same workspace).
- Reset layout button and palette command restore defaults.
- Fullscreen hides the three panels; editors keep their text; Esc or the button exits.
- Narrow window (390 px): no horizontal scroll; sidebar and AI panel hidden by existing rules.
- E2E: drag handle changes sidebar width (assert bounding box), keyboard resize works, fullscreen hides AI panel, reload keeps the width. Gates green.

## Out of scope

- Full session restore (tabs, active project, chat mode): 3.1.9.
- Drag-and-drop panel docking or floating panels: not in 3.1.
- Touch pinch gestures: pointer drag covers mouse and basic touch.
