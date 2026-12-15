# Subphase 3.1.6 — Command Palette

Status: **Done. Validated Dec 15, 2026.**
Date: Dec 15, 2026.

## Scope

- `Ctrl/Cmd+K` opens a centered dialog. `Esc`, outside click, or a second
  `Ctrl/Cmd+K` closes it. Input filters as you type. Arrow keys move the
  active row. Enter runs it. Mouse click runs it too.
- Command registry in `components/ide/commands/registry.ts`. Each command:
  unique id, label, category, shortcut hint, availability condition,
  execution handler. Future modules can register more commands.
- Commands for this subphase:
  - Open project (one per project in the workspace; route push).
  - Open artifact (one per non-archived artifact in the active project;
    `ide.openTab` with a real `artifact:<id>` tab).
  - Open Product Brain record (one per non-archived entity; real `entity:<id>` tab).
  - Create document (creates an untitled DOCUMENT artifact via the existing
    create hook and opens its tab).
  - Search workspace (3.1.7 note: workspace search endpoint does not exist
    yet; this command focuses the explorer search field).
  - Open AI assistant (shows the panel and focuses chat input).
  - Switch AI mode Ask, Plan, Agent.
  - Toggle sidebar, Toggle bottom panel, Toggle split editor.
  - Change theme (toggles dark class and the saved `framelyt-theme` value).
  - Navigate recent artifacts (open recent tabs; "Go to Overview").
- Dirty-tab guard: navigation that would discard unsaved work is blocked by
  the existing confirm in the editor area. Palette-open commands never bypass
  permissions; project jumps go through the route gate.
- No backend change. No new library.

## Deferred

- Workspace search execution (3.1.7). The palette search filters local
  project lists only in this subphase.
- Command registration UI. Registration is code-only.
- Fuzzy scoring beyond substring match on label and category.
