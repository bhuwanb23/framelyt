# Subphase 3.1.9 — Workspace State Management

Status: **Done. Validated Dec 15, 2026.**
Date: Dec 15, 2026. Prerequisite: 3.1.8 Layout Management done.

## Scope

- Persist open tabs and the active tab per project.
- Persist panel visibility: sidebar, AI panel, bottom panel (open/closed and bottom tab), split editor.
- Persist panel sizes (from 3.1.8) in the same session record.
- Persist explorer expansion (open groups, show-archived) per project.
- Persist selected project per workspace: the last opened IDE project auto-selects in the workspace panels.
- Persist pinned tabs.
- Persist chat mode (Ask/Plan/Agent). It is part of panel state.
- Preferred theme: already persists under `framelyt-theme`. Keep. No duplicate copy.
- Recent artifacts: already derived from backend `updatedAt` in the explorer. No extra storage. Restored open tabs cover the rest.
- Reset session: one palette command clears the saved session and returns to defaults. It does not touch theme, favorites, or product data.

## Storage strategy

- Browser storage only (`localStorage`). One key per workspace and project:
  `framelyt-session-3-1-9:<workspaceId>:<projectId>`.
- Selected project: `framelyt-last-project:<workspaceId>` (browser only).
- Cross-device user settings API: **not supported here.** The only settings store is workspace `settingsJson` (admin only, workspace level, used for approval rules). Per-user UI preferences on the server need a new user settings feature. Recorded as future work. Do not fake it.
- Canonical product data never moves to browser storage. The session holds ids, titles, and UI flags only. No artifact content, no entity payloads.
- 3.1.8 continuity: sizes fall back to the old `framelyt-layout-3-1-8:<workspaceId>` key when no 3.1.9 session exists yet.

## Decisions

- Load once at provider start (lazy state init), validate hard, then save on change. Bad or partial data falls back field by field to defaults. A broken session must never block the IDE.
- Validation rules: tab kinds and ids must be strings with the right prefix shape; duplicate tab ids are dropped (keep first); tabs capped at 30; titles truncated at 200 chars; `projectId` on a tab is forced to the current project; active tab must be one of the restored tabs, else the first tab; Overview tab is always present; pinned ids intersect the restored tabs; booleans must be real booleans; chat mode and bottom tab must be known values; sizes clamp to the 3.1.8 limits.
- Stale tabs are safe: a deleted artifact or entity tab loads its record from the backend and shows the existing error or read-only state. Restore never creates, edits, or duplicates product data. It only opens views.
- Fullscreen is **not** restored. A reload always lands in normal mode, so the user never lands in a hidden-panel state with no visible exit. Panel visibility and sizes still restore.
- Save gate: the workspace route provider (`projectId` empty) never writes a project session. Only the IDE provider for a real project writes.
- Unsaved editor text is not persisted. Dirty text lives only in the mounted editor (3.1.4). A reload loses unsaved text and restores the last saved version. Recorded limit.
- Explorer expansion moves from local component state into `IdeSession` (`explorerOpenGroups`, `explorerShowArchived`) so it persists with the rest. The explorer reads through context.
- Reset session clears the 3.1.9 session key and the old 3.1.8 layout key, then defaults take over (Overview tab active, sidebar and AI panel open, bottom and split closed, default sizes, chat mode Ask). Theme, favorites, recent searches, and assistant history are untouched.
- Esc exits fullscreen (small fix carried from 3.1.8): Escape in fullscreen, with no dialog open, turns fullscreen off.

## Acceptance

- Open two tabs, activate one, hide the AI panel, open the bottom panel, collapse an explorer group. Reload. Same tabs, same active tab, same panels, same explorer state.
- Reload twice. No duplicate tabs and no duplicate artifacts.
- Corrupt the saved session in browser storage. Reload. IDE opens with defaults, no crash.
- The last opened project is pre-selected in the workspace Product Brain panel.
- Reset session empties the saved state and restores defaults after reload.
- E2E covers restore plus corrupt-data fallback. Gates green.

## Out of scope

- Cross-device sync and any server-side user settings API.
- Editor text and cursor restore.
- Persisting assistant history server-side (browser-only since 3.1.5).
