# UI Page Specs — Index (as-built inventory for the high-end redesign)

_Snapshot: 2026-12-30. Companion to
[01-page-and-navigation-map.md](../01-page-and-navigation-map.md) (older,
2026-12-26 — studio availability there is superseded by this set) and
[02-base-pages-prototype-brief.md](../02-base-pages-prototype-brief.md).
Every file below describes one **page** (route or IDE studio/tab surface)
with its zones, exact components (with source files), interactions,
data, states, accessibility, and redesign direction. Paths are
repo-relative under `apps/web/src`._

## How the app is structured

- **8 URL routes** (`app/**/page.tsx`). Everything after
  `/workspace/:wsId/projects/:prId` is **one IDE shell page** whose
  "pages" are editor tabs.
- **13 IDE sections** in the FEATURES nav open as `section:` tabs.
  Real workspaces: Overview, Research, Ideation, Requirements,
  Roadmaps, Tasks (Execution Studio), Decisions, Presentations,
  Analytics, Graph. Canvas/Documents/Strategy section tabs are
  placeholders — their content opens via explorer artifact tabs.
- Docked surfaces that persist across tabs: **AI assistant** (right),
  **Collaboration stack** (left sidebar bottom), **Bottom panel**,
  **Status bar**, **Project explorer** (left sidebar).

## Page list

| #   | Page                              | Entry / route                                     | File                                                           |
| --- | --------------------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| 01  | Landing                           | `/`                                               | [01-landing.md](./01-landing.md)                               |
| 02  | Login / Sign-up                   | `/login`                                          | [02-login.md](./02-login.md)                                   |
| 03  | Workspace list                    | `/workspace`                                      | [03-workspace-list.md](./03-workspace-list.md)                 |
| 04  | Workspace home                    | `/workspace/[workspaceId]`                        | [04-workspace-home.md](./04-workspace-home.md)                 |
| 05  | IDE shell (chrome)                | `/workspace/[ws]/projects/[pr]`                   | [05-ide-shell.md](./05-ide-shell.md)                           |
| 06  | Project Overview                  | IDE section "Overview"                            | [06-project-overview.md](./06-project-overview.md)             |
| 07  | Research Studio                   | IDE section "Research"                            | [07-research-studio.md](./07-research-studio.md)               |
| 08  | Ideation Studio                   | IDE section "Ideation"                            | [08-ideation-studio.md](./08-ideation-studio.md)               |
| 09  | Canvas Studio                     | Explorer Canvas group → artifact tab              | [09-canvas-studio.md](./09-canvas-studio.md)                   |
| 10  | Documents Studio                  | Explorer Documents group → artifact tab           | [10-documents-studio.md](./10-documents-studio.md)             |
| 11  | Strategy                          | IDE section "Strategy" (**GAP**)                  | [11-strategy.md](./11-strategy.md)                             |
| 12  | Requirements Studio               | IDE section "Requirements"                        | [12-requirements-studio.md](./12-requirements-studio.md)       |
| 13  | Roadmaps Studio                   | IDE section "Roadmaps"                            | [13-roadmaps-studio.md](./13-roadmaps-studio.md)               |
| 14  | Execution Studio (Tasks)          | IDE section "Tasks"                               | [14-tasks-execution-studio.md](./14-tasks-execution-studio.md) |
| 15  | Decisions Studio                  | IDE section "Decisions"                           | [15-decisions-studio.md](./15-decisions-studio.md)             |
| 16  | Presentations Studio              | IDE section "Presentations"                       | [16-presentations-studio.md](./16-presentations-studio.md)     |
| 17  | Analytics Studio                  | IDE section "Analytics"                           | [17-analytics-studio.md](./17-analytics-studio.md)             |
| 18  | Impact Graph                      | IDE section "Graph"                               | [18-impact-graph.md](./18-impact-graph.md)                     |
| 19  | AI Assistant panel                | Right dock, Ctrl+J                                | [19-ai-assistant-panel.md](./19-ai-assistant-panel.md)         |
| 20  | Global search & command palette   | Ctrl+Shift+F / Ctrl+K                             | [20-search-and-commands.md](./20-search-and-commands.md)       |
| 21  | Collaboration surfaces            | Left sidebar stack + inboxes                      | [21-collaboration-surfaces.md](./21-collaboration-surfaces.md) |
| 22  | Project Explorer & entity preview | Left sidebar tree                                 | [22-project-explorer.md](./22-project-explorer.md)             |
| 23  | Settings                          | `/settings` (**stub → target IA**)                | [23-settings.md](./23-settings.md)                             |
| 24  | Public share pages                | `/share/[token]`, `/shared/presentations/[token]` | [24-share-pages.md](./24-share-pages.md)                       |
| 25  | Design system & global states     | tokens, primitives, patterns                      | [25-design-system.md](./25-design-system.md)                   |

## Redesign reading order

1. [25-design-system.md](./25-design-system.md) — tokens/primitives first;
   the current UI has exactly **one** shared primitive (`ui/button.tsx`).
2. [01](./01-landing.md) → [02](./02-login.md) → [03](./03-workspace-list.md)
   → [04](./04-workspace-home.md) — the unauthenticated→workspace funnel.
3. [05-ide-shell.md](./05-ide-shell.md) — the frame everything lives in.
4. Studios in journey order: Overview → Research → Ideation → Canvas →
   Documents → Requirements → Roadmaps → Tasks → Decisions →
   Presentations → Analytics → Graph.
5. Cross-cutting: AI assistant, search/commands, collaboration, share.

## Global gaps flagged across specs

- `/settings` shipped (Wave 5, doc 23): Profile/Appearance/Notifications/
  Collaboration defaults/Presence/Accessibility wired to real APIs;
  AI + Workspace sections deferred (no backend). Preferences logic is
  shared between Settings and the sidebar Team tab.
- Entity tabs are **read-only previews**; editing happens in studio panels.
- `ROADMAP`/`REPORT`/`DATASET` artifacts open a generic text editor
  when opened as artifacts (PRESENTATION routes to its editor; ROADMAP
  got an "Open in Roadmaps studio" affordance in Wave 5 — full
  tab-kind rerouting still deferred).
- Landing is a health-check page, not a product landing.
- No icon system, no chart library in the shell chrome (analytics uses
  its own SVG/renderers), minimal shared primitives — see doc 25.
