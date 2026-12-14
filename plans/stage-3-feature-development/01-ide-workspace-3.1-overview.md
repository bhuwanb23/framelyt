# Stage 3.1 — Cursor-like IDE Workspace (Overview)

Status: **Overview only. No code until user sends the first subphase.**
Date: Dec 14, 2026. Prerequisite met: Stage 2 complete (see `docs/09-stage2-handoff/11-final-stage2-check.md`).

## 1. What exists today (verified in code)

- `apps/web/src/components/ide/workspace-shell.tsx` — one file, 1,023 lines. Top bar, left section list, center tabs, right AI panel shell, bottom bar.
- All real panels (Projects, Product Brain, Artifacts, Knowledge search, AI context, Agent run, Approvals) are stacked inside the "Overview" tab. Tabs today switch fixed section names, not real items.
- Left nav labels are demo sections (Research, Ideation, Canvas…). They open no real content.
- Right AI panel is a placeholder. Send shows a note. No API call.
- Project choice is a local `<select>` (`brainProjectId`) used by the panels. There is no one project context for the whole shell.
- Artifacts can be created and listed. Content cannot be opened or edited in the web app.
- No explorer tree, no command palette, no workspace-wide search, no resizable panels. Only the theme persists (`localStorage`, `framelyt-theme`).
- Root layout wraps every page in a centered column (`max-w-5xl`). An IDE needs the full screen height.
- Web has no component tests. One Playwright smoke flow exists.

## 2. What Stage 2 already gives us (no new backend core needed)

Real APIs under `/api/v1`: workspaces and members, projects, Product Brain entities and sources, artifacts with versions and restore, knowledge ingest and keyword search, context build, agent runs with events and cancel, staged changes, approvals, relationship trace and dependencies, changes and impact, outbox events, jobs, audit history, `/ai/generate`.

So 3.1 is mostly frontend work on proven APIs. Small backend additions only where a real gap exists:

- **Workspace-wide search (3.1.7):** keyword search is per project today. Add one workspace-scoped search endpoint that reuses the same search service and the same membership check (outsider 404). One endpoint, not a new engine.

Everything else composes from existing endpoints.

## 3. Boundaries (what 3.1 is NOT)

- **Not Feature 2 (AI Chat):** model tool-calling and real provider answers stay later. 3.1.5 wires the panel to existing endpoints honestly: Ask runs read-only steps, Plan/Agent run the existing run API, context comes from the 2.5 engine. The test provider stays the default. No fake replies.
- **Not Feature 3 (Product Brain UI):** entity tabs in 3.1 are previews (title, type, payload, status, version, links if cheap). Full entity editing stays in Feature 3.
- **Not Feature 4 (Document Studio):** the 3.1 editor is plain text/markdown with save and version conflict handling. Rich editing stays later.
- No new studios, no new tables, no Redis/Docker claims.

## 4. Target architecture (3.1.1 deliverable, in brief)

Split the monolith by panel, with behavior kept identical at first:

```text
apps/web/src/components/ide/
  workspace-shell.tsx     layout frame only
  ide-context.tsx         one shared state: workspace, active project, open tabs, panels, layout
  project-explorer.tsx    left tree (3.1.3)
  editor-area.tsx         tabs + editor (3.1.4)
  ai-assistant-panel.tsx  right panel (3.1.5)
  command-palette.tsx     Ctrl/Cmd+K dialog (3.1.6)
  status-bar.tsx          bottom bar + activity (3.1.10)
```

Rules:

- One `IdeContext` holds the active project. Every panel reads it. The local project `<select>` in each panel goes away.
- Tabs are keyed by real ids: `artifact:<id>`, `entity:<id>`. A tab is not a section name.
- Panels load with the existing typed `apiFetch`. No new fetch layer.
- No new libraries. Resize handles and the palette are hand-built small components (same pattern as theme persistence).
- State persists in `localStorage` under one versioned key per workspace (3.1.9), like the theme key today.

## 5. Subphase plan

| Sub    | Work                                                                                                                                                                                                                                                                                                   | Key rules                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| 3.1.1  | Component split of the monolith, behavior unchanged. Architecture note in `docs/03-architecture/`.                                                                                                                                                                                                     | Gates green after the split. No layout change yet.                                    |
| 3.1.2  | Full-screen shell. Fix the root layout column so the workspace route fills the viewport. Top bar (project switcher slot, search slot, sign out), left, center, right, bottom regions. Responsive collapse on small screens.                                                                            | Other pages keep their look.                                                          |
| 3.1.3  | Project Explorer: project switcher on top; groups for Artifacts, Research (SOURCE), Requirements (REQUIREMENT), Tasks (TASK), Roadmap (MILESTONE), and the rest of Product Brain types. Click opens a tab.                                                                                             | Counts from real lists. Archived hidden by default.                                   |
| 3.1.4  | Editor + tabs: open artifact reads content; edit then Save calls PATCH with `expectedVersion`; stale save shows the 409 conflict clearly; unsaved dot is real (compare to loaded content). Entity tabs show a read-only preview.                                                                       | Never overwrite silently. Close a dirty tab asks first.                               |
| 3.1.5  | AI Assistant panel wired to real APIs: mode Ask/Plan/Agent; prompt sends one run step set built in the panel (read tools for Ask/Plan, draft tool for Agent); result and run state shown; approval created by Agent links to the Approvals panel.                                                      | Honest labels: test provider until a real key exists. No step JSON shown to the user. |
| 3.1.6  | Command Palette (Ctrl/Cmd+K): jump to project, artifact, entity; toggle AI panel; toggle theme; sign out. Keyboard arrows + Enter + Esc.                                                                                                                                                               | Filters as you type. Works with mouse too.                                            |
| 3.1.7  | Global search: new workspace search endpoint; palette and a search field both use it; a hit opens the right tab.                                                                                                                                                                                       | Workspace-scoped. Outsider gets 404. Keyword only, stated in the UI.                  |
| 3.1.8  | Resizable panels: drag handles between left/center/right; min and max widths; sizes save.                                                                                                                                                                                                              | Keyboard-accessible separators (arrow keys).                                          |
| 3.1.9  | Persistent session: active project, open tabs, panel open/closed, sizes, chat mode — restored on reload, per workspace.                                                                                                                                                                                | Versioned key. Bad saved state falls back to defaults, never crashes.                 |
| 3.1.10 | Activity and status center: bottom bar shows API health, pending approvals count, latest agent run state, background jobs. Clicking opens a small list fed by existing endpoints.                                                                                                                      | Poll gently (only while the page is open). Errors show plain text, not a broken bar.  |
| 3.1.11 | UX polish + accessibility: focus styles, aria labels on tabs/dialogs/separators, Esc closes dialogs, reduced-motion respect, shortcut hints.                                                                                                                                                           | Full keyboard path: palette → tab → editor → save.                                    |
| 3.1.12 | Integration + validation: extend Playwright E2E (register → workspace → project → open artifact tab → edit + save → palette jump → search hit → Ask run). Screenshot review of the shell (Stage 2 panels were never visually checked — this time they are). Full gates. Update handoff docs + tracker. | No claim without a seen screen or a passed test.                                      |

## 6. Risks and honest limits

- **Monolith split risk:** 3.1.1 must change structure only, with gates after. If a panel breaks, stop and fix there.
- **Layout risk:** the root layout change touches all pages. Verify home, login, settings, and workspace list still look right (E2E + screenshots).
- **AI limit (unchanged):** no model chooses tool steps yet. The panel builds fixed step sets. Say so in the UI and in docs.
- **Search limit (unchanged):** keyword only until embeddings exist (Feature 3 era). Semantic asks still return 400.
- **Unproven items stay unproven:** Docker, CI on GitHub, Redis/worker restarts. 3.1 does not claim them.

## 7. Gate for 3.1

Each subphase: its own plan file in this folder, implement, integrate, test, update tracker. 3.1 is done only when the E2E flow above passes through the real IDE, the shell was seen on screen, and all gates pass (build, typecheck, lint, tests, E2E, secret scan).

## 8. Next step

User sends 3.1.1 (or edits this plan). No coding before that.
