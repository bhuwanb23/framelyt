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

## As built — IDE wave (2026-12-30)

Prototype convergence (`ide_shell.html` + `ide_shell_command_centre.html`),
chrome only — layout state, shortcuts, resize handles and error boundaries
unchanged; every aria-label/text contract preserved:

- **TopBar:** brand tile, token-styled workspace/project selects, icon
  actions (Search, Commands, Notifications with real pending-approval
  badge, AI toggle, Fullscreen, Reset layout), initials avatar on the
  profile menu button.
- **LeftSidebar:** lucide icon per section (Overview compass, Research
  flask, Ideation lightbulb, Canvas pen-tool, Documents file-text,
  Strategy target, Requirements list-checks, Roadmaps map, Tasks kanban,
  Decisions scale, Presentations presentation, Analytics chart, Graph
  network); active item is a secondary-container pill with `aria-current`.
- **TabBar:** kind icons (section/artifact/entity/research), pin icon
  replaces the 📌 glyph, Lucide X close buttons, split-editor icon;
  dirty dot, drag reorder, context menu unchanged.
- **AI dock:** "AI Dock" header with Sparkles tile; Ask/Plan/Agent mode
  pills; composer chips/textarea/menu/send restyled to tokens (real
  @-reference and /-command behavior unchanged; no voice/attach decor).
- **BottomPanel:** pill tabs (Agent logs / Background jobs / Activity
  history / Diagnostics), token cards; still toggle-open, polled feed.
- **StatusBar:** dark primary footer with live health dot (ok/warning/
  error from the existing diagnostics poll), project, pending approvals,
  agent state, jobs — same texts/aria-labels.
- **CommandPalette:** rounded-2xl token panel, secondary-container
  active row; keyboard behavior unchanged.
- IDE route gate blocks restyled to the shared gate card language
  (texts/links unchanged: "Sign in required"/"Go to sign in",
  "Project not found"/"Back to workspace").
- Verified by `tests/e2e/ide-shell-redesign.spec.ts` + regressions;
  screenshots `brag-output/work/ide-*.png`.

## As built — route gating (2027-01-01)

- The IDE project route (and every protected route) is now gated at the edge: `apps/web/src/middleware.ts` redirects anonymous requests on `/workspace*` and `/settings` to `/login?callbackUrl=<attempted path>` before any page renders (Better Auth `getSessionCookie`, prefix `framelyt`). The in-page sign-in blocks became redirect backstops (`SignInRedirect` in `workspace-gate.tsx`, reused by the IDE route and Settings) for expired/forged cookies whose API calls 401; loading/not-found/error gates are unchanged.
- Public routes remain `/`, `/login`, `/share/[token]`, `/shared/presentations/[token]`. Verified by `tests/e2e/auth-gating.spec.ts` + updated anonymous assertions in `smoke`/`ide-shell-redesign`/`redesign-fixes`.

## As built — global shell map (2027-01, shell unification)

- `IdeChrome` (CSS-hide header/footer on the IDE route) is deleted. The root layout now renders `RouteShell`, which assigns chrome structurally by pathname: site header/footer only on `/`; `AppFrame` full-viewport on `/workspace`, `/workspace/:id`, `/settings`; bare on `/login` + share pages; the IDE project route keeps its immersive own chrome (unchanged). AppFrame itself went flush (h-dvh, edge-to-edge rail + topbar strip + padded scroll region) — no more app-inside-a-page-card framing anywhere.

## As built — persistent shell + flow fixes (2027-01, broken-flow fix)

- `RouteShell` now **owns the single AppFrame instance** for app routes (pages render content only), so the sidebar/topbar never remount between `/workspace`, home, and `/settings` — collapse state and ⌘K handling persist. `workspaceId` is derived from the pathname in the shell; the home frame publishes the fetched workspace name via `WorkspaceNameContext` (`useWorkspaceNameSetter`, cleared on unmount) for the rail label. New spec `app-shell-flow` proves collapse survives a rail navigation.
- AppFrame gained an app-level ⌘K command palette (`app-command-palette.tsx`: nav, settings sections, live workspace switcher, create/theme/sign-out) and a create-workspace modal (`create-workspace-dialog.tsx`); the old focus-a-page-input search and list-only New Workspace focus are gone. Soft sign-out (no full reload), rail brand → `/workspace`, keyed content enter animation (`.shell-content-enter`, reduced-motion safe). IDE route untouched.
