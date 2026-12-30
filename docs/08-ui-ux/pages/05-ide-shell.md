# 05 — IDE shell (`/workspace/[ws]/projects/[pr]`)

_Sources: `app/workspace/[workspaceId]/projects/[projectId]/page.tsx` · `components/ide/shell/*` · `editor/*` · `activity/bottom-panel.tsx` · `status/status-bar.tsx`_

## Purpose

The application frame. One gated route, full viewport (`h-dvh`, no
page scroll), mounts the resizable shell: TopBar, left sidebar,
editor tab area, right AI dock, bottom panel, status bar. Every
studio (docs 06–18) renders inside the editor region.

## Gate states (route page)

| State                 | UI                                           |
| --------------------- | -------------------------------------------- |
| Checking access       | Skeleton (`aria-label="Loading project"`)    |
| 401                   | "Sign in required" block → link to `/login`  |
| 404 / wrong workspace | "Project not found" → link back to workspace |
| Other error           | "Could not open project" + retry             |

Content renders only after the backend proves access. Outsiders get
404 (existence never leaks).

## Chrome components

| Zone           | File                            | Contents                                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shell frame    | `shell/ide-shell.tsx`           | `aria-label="IDE shell"`; resizable panels, sidebar/AI toggles, mobile collapse, fullscreen focus                                                                                                                                                                                                      |
| TopBar         | `shell/top-bar.tsx`             | Workspace selector, project selector, Breadcrumb (ws / project / tab; Documents segment for doc tabs), Search (Ctrl+Shift+F), Commands (Ctrl+K), Notifications (n) → bottom panel Activity, Show/Hide AI panel, Fullscreen, Reset layout, Profile menu (name/email, theme toggle, shortcuts, sign out) |
| Left sidebar   | `shell/left-sidebar.tsx`        | `aria-label="Project sidebar"`: FEATURES nav (13 sections → `section:` tabs), ProjectExplorer (doc 22), TeamPanel, CollaborationPanel (doc 21), Hide sidebar                                                                                                                                           |
| TabBar         | `editor/tab-bar.tsx`            | Drag-reorder, dirty dot, pin, close; dirty-close confirm ("Save and close / Discard and close / Cancel"), close-others confirm                                                                                                                                                                         |
| Editor area    | `editor/editor-area.tsx`        | `aria-label="Editor"`; section/artifact/entity/research tab dispatch, split pane (previously active artifact tab, resizable), fullscreen toggle, empty state "No tab open"                                                                                                                             |
| Bottom panel   | `activity/bottom-panel.tsx`     | Tabs: Agent logs · Background jobs · Activity history (refresh) · Diagnostics; open via TopBar notifications / StatusBar                                                                                                                                                                               |
| Status bar     | `status/status-bar.tsx`         | API status (checking/ok/degraded/unreachable) + queue kind → Diagnostics; jobs count → Jobs tab                                                                                                                                                                                                        |
| Resize handles | `shell/panel-resize-handle.tsx` | Pointer drag resizing for sidebar/docks                                                                                                                                                                                                                                                                |
| Error boundary | `shell/error-boundary.tsx`      | Catches render crashes per-region                                                                                                                                                                                                                                                                      |

## Tab kinds

| Kind     | ID                     | Renderer                                                         |
| -------- | ---------------------- | ---------------------------------------------------------------- |
| Section  | `section:<Name>`       | Studio workspace (docs 06–18)                                    |
| Artifact | `artifact:<id>`        | CanvasStudio / DocumentEditor / GenericArtifactEditor (registry) |
| Entity   | `entity:<id>`          | EntityPreview — **read-only** (doc 22)                           |
| Research | `research:<sessionId>` | ResearchWorkspace bound to session                               |

Artifact tabs stay **mounted** while inactive (unsaved work survives
switching). Layout (open tabs, panel sizes) persists per user/project.

## Keyboard map

Ctrl/Cmd+K palette · Ctrl+Shift+F search · Ctrl+S save · Ctrl+W close
tab · Ctrl+Tab next · Ctrl+B sidebar · Ctrl+J AI panel · Alt+1…9 tabs ·
Esc close dialog · Alt+C comment composer · Alt+R review inbox.

## Redesign direction

- This frame IS the product's high-end moment: invest in a refined
  command-center chrome — command-palette-first navigation, grouped
  TopBar actions with tooltips + shortcut hints, slim icon rail option
  for the FEATURES nav, glass/elevated docks with clear resize affordances.
- Keep the aria landmarks (`IDE shell`, `Project sidebar`,
  `Feature navigation`, `Breadcrumb`, `Editor`) — E2E and a11y depend
  on them. Keep gated-route states verbatim.
- Mobile: sidebar collapses below the explorer; ensure TopBar wraps
  without horizontal scroll (breadcrumb already hides on small screens).
