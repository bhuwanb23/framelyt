# Subphase 3.1.4 — Editor and Tab System (Locked)

Status: **Locked after code check. Build now.**
Date: Dec 15, 2026. Prerequisite: 3.1.3 explorer done and gated.

## Objective

The center is a working editor. Users open artifacts, edit text, save, and
switch tabs. Unsaved work is never lost quietly. Only artifacts are edited in
this subphase. Entities stay read-only previews.

## What exists today

- `EditorArea` shows an artifact summary only. It says editing arrives in 3.1.4.
- `TabBar` switches and closes tabs. It has one split toggle button.
- `IdeContext` holds tabs, the active tab, and the split flag. It has no dirty
  state, no pin state, no reorder, and no save commands.
- Artifact API works: `PATCH /artifacts/:id` with `expectedVersion`. A content
  edit makes a new revision and grows the version. A version mismatch is 409.
  Title-only edits make no revision.
- Artifact rows are immutable. A save returns the new version.

## Editor plan

One `GenericArtifactEditor` serves every artifact type in this subphase. A
registry maps each artifact type to its editor. Future editors register in the
same place:

| Artifact type            | Editor this subphase  |
| ------------------------ | --------------------- |
| DOCUMENT                 | GenericArtifactEditor |
| CANVAS                   | GenericArtifactEditor |
| ROADMAP                  | GenericArtifactEditor |
| PRESENTATION             | GenericArtifactEditor |
| DIAGRAM, REPORT, DATASET | GenericArtifactEditor |

The editor shows the title input, the type and version line, an archived
warning when archived, a large text area, and Save and Discard buttons. Saving
sends the title and content with `expectedVersion`. On success the editor
refreshes its saved values, clears the dirty mark, and asks all lists to
reload. On 409 it shows a conflict notice with a Refresh button. Refresh loads
the newest saved title, content, and version, and throws the unsaved text
away. Reload is the only conflict recovery in this subphase. No merge.

## Files

- `components/ide/editor/registry.ts`: map artifact type to editor id.
- `components/ide/editor/generic-artifact-editor.tsx`: the editor.
- `components/ide/editor/tab-bar.tsx`: dirty dot, pin button, close for
  pinned tabs opens a small menu (pin, close, close others). Tab buttons are
  draggable for reorder. Split button text says the split pane is not yet
  supported. `aria-label` on the tab bar marks the drag hint.
- `components/ide/preview/entity-preview.tsx`: the entity preview, moved out
  of `editor-area.tsx`.
- `components/ide/editor/editor-area.tsx`: keep mounted editor state while
  switching tabs. Editors must not unmount on tab switch (state loss). Split
  pane when open shows the second most recent artifact tab or a hint text.
- `features/ide/state/ide-context.tsx`: add dirty tabs set, pinned tabs set,
  focusTab, moveTab, togglePinned, requestCloseTab, closeTabNow,
  closeOtherTabs, saveRequest map. `closeTab` must respect dirty and pinned:
  dirty close raises `closeConfirm` in provider state, pinned close is
  ignored until unpinned or forced.
- `features/ide/types/ide.ts`: add `pinned?: boolean` to `IdeTab` is not
  separate state — keep pinned ids in a set in context. Add `IdeTab` fields:
  `pinned: boolean` directly on the tab object.
- `lib/api/artifacts.ts`: add `getArtifact`, `updateArtifactContent`.
- `tests/e2e/smoke.spec.ts`: add editor test.

## Tab behavior

- Multiple tabs: already works. Keep it.
- Switching: click or Ctrl+1..9, Ctrl+Tab, Ctrl+Shift+Tab, Alt+Left and
  Alt+Right.
- Closing: X button. If dirty, ask save, discard, or cancel. If pinned, the
  X only unpins. Context menu on a tab: Close, Close Others, Pin/Unpin.
- Reorder: drag tab buttons. HTML5 drag, no library.
- Pinned: smaller width, X hidden, title truncates. Pinned tabs stay on the
  left after reorder? No — pin does not reorder. Keep simple.
- Dirty mark: dot before the title. Tab title gets `*` in aria label.
- Split editor: one split flag. When on, the second pane shows the previously
  active tab's editor if it is an artifact and not the active one. Else a hint.
- Loading: skeleton rows in the editor while the artifact loads.
- Version conflict: notice with Refresh and View saved buttons. Refresh
  discards unsaved text and loads the current saved version.

## Keyboard

- Ctrl+S: save active artifact editor.
- Ctrl+W: close active tab (asks when dirty).
- Ctrl+Tab / Ctrl+Shift+Tab: next and previous tab.
- Alt+1..9: jump to tab n.
- Ctrl+B: toggle sidebar.
- Ctrl+J: toggle bottom panel.
- Ctrl+Shift+E: toggle split.
- Esc: close confirm dialog.

These keys must not fire while typing in inputs except Ctrl+S. Ctrl+S always
saves when an artifact editor is active.

## Save flow

Editor keeps `savedTitle`, `savedContent`, `savedVersion`. Dirty means the
current title or content differs from saved. Save sends title and content
with `expectedVersion = savedVersion`. Success updates saved values to the
sent values plus the returned version, clears dirty, and bumps the data
version so lists reload. On 409 the editor shows the conflict notice and
keeps the unsaved text until the user refreshes.

## Test

API already covers PATCH version rules in 2.3. No backend change. E2E: open
the IDE, create an artifact in Overview, open it from the explorer, edit the
content, see the dirty dot, save with Ctrl+S, see the dot clear, switch to
Overview and back (text kept), close the tab, reopen, and see the saved text.
Also: edit, close while dirty, choose Discard, tab closes.

## Deferred

- Specialized editors (rich text, canvas, roadmap, slides). Later features.
- Entity editing. Feature 3.
- Merge on conflict. Refresh only.
- Saved session across reloads. 3.1.9.
