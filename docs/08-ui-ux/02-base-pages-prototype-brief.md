# 02 — Base Pages Prototype Brief (UI improvement phase, step 1)

_Prototype brief for the app's **base pages and shell frame only** —
everything that is not a feature studio. Feature briefs (Overview,
Research, Ideation, Canvas, Documents, Requirements, Roadmaps, Tasks,
Graph, collaboration panels) follow one by one in later docs.
Companion: [01-page-and-navigation-map.md](01-page-and-navigation-map.md)
holds the full as-built inventory this brief is derived from._

## How to use this brief

- Work top-to-bottom: §1 global frame → §2 simple pages → §3 workspace
  list ("dashboard") → §4 IDE shell frame (the big one) → §5–6 public
  share + settings.
- Each page has a **layout sketch**, a **region table** (what goes where),
  **interactions & states**, and **data needs**.
- **Merge safety:** when you merge your prototype back, keep the
  `aria-label`s and `data-testid`s listed in §8 — E2E tests depend on
  them. Keep theme tokens (`var(--background)`, `var(--border)`,
  `var(--muted)`) instead of hard-coded colors so dark mode keeps working.

## 0. The base surface map (what "base" means here)

There is **no standalone dashboard route**. "Dashboard-like" surfaces today:

- `/workspace` — your workspaces list (the entry dashboard after login)
- `/workspace/:id` — workspace home (project entry + Overview panels)
- Inside the IDE: the **Overview tab** and the collaboration
  **DashboardPanel** slot (feature briefs, later)

```mermaid
flowchart TD
  Landing["/ landing"] --> Login["/login"]
  Login -->|"success → /workspace"| WsList["/workspace list"]
  WsList -->|"open"| WsHome["/workspace/:id home"]
  WsHome -->|"open project"| Ide["IDE shell (this brief: frame only)"]
  Ide -.->|"create link"| Share["/share/:token public"]
  Header["Site header on all non-IDE pages"] -.-> Landing
  Header -.-> Login
  Header -.-> WsList
  Header -.-> Settings["/settings"]
```

## 1. Global frame (all non-IDE pages)

Source: [app/layout.tsx](../../apps/web/src/app/layout.tsx) +
[shell/ide-chrome.tsx](../../apps/web/src/components/ide/shell/ide-chrome.tsx)

```text
┌──────────────────────────────────────────────────────────────┐
│ Framelyt   Workspace   Settings   Login            [Theme]   │  site header
├──────────────────────────────────────────────────────────────┤
│            centered column (max-w-5xl, generous padding)     │
│                         page content                         │
└──────────────────────────────────────────────────────────────┘
```

| Region        | Needs                                                                                                          | Notes                                              |
| ------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Site header   | Brand link `Framelyt` → `/`; nav links **Workspace**, **Settings**, **Login**; theme toggle (right)            | Stays on every non-IDE page                        |
| Page column   | Centered, readable width (`max-w-5xl`), vertical padding                                                       | IDE route breaks out of this (below)               |
| IDE exception | On `/workspace/:wsId/projects/:prId` the header hides and content goes full-viewport (`h-dvh`, no page scroll) | Your shell prototype owns 100% of the screen there |

## 2. Simple pages

### 2.1 Landing — `/`

Source: [app/page.tsx](../../apps/web/src/app/page.tsx)

```text
┌──────────────────────────────────────────────────────────────┐
│ Framelyt PM                                                  │
│ AI-Native Product Development IDE — Stage 1 foundation shell │
│ [ Check API health ]                                         │
│ API health: ok at <timestamp>                                │
└──────────────────────────────────────────────────────────────┘
```

| Region       | Needs                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Heading      | Product name ("Framelyt PM") + one-line tagline                                                                                      |
| Health probe | Button "Check API health" → status line (`role="status"`): `Not checked yet.` → `API health: ok at …` or error text with status/code |

States: idle / success / API error. This is a foundation page, not a
marketing landing — your prototype can freely expand it, but keep a
health/status affordance if you merge it as-is. Data: `getHealth()`.

### 2.2 Login / sign-up — `/login`

Source: [app/login/page.tsx](../../apps/web/src/app/login/page.tsx)

```text
┌────────────────────────────┐
│ Login        (or Create    │
│              account)      │
│ Name        [ signup only ]│
│ Email       [____________] │
│ Password    [____________] │
│ ⚠ error (role=alert)       │
│ [ Login / Create account ] │  full width
│ New here? Create an account│  mode toggle link
└────────────────────────────┘
```

| Region      | Needs                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Card        | Centered narrow column (`max-w-sm`), title switches Login ⇄ Create account                                                       |
| Fields      | Name (sign-up only, autocomplete=name), Email (required, type=email), Password (required, min 8 chars, autocomplete current/new) |
| Submit      | Full-width button; busy state "Please wait…" + disabled while pending                                                            |
| Error       | Inline alert under password (`role="alert"`)                                                                                     |
| Mode toggle | Text button under the form ("New here? Create an account" ⇄ "Already have an account? Login"), clears error                      |

Behavior: success → `/workspace`. Network-failure copy currently says
"Start it with: pnpm --filter @onesource/api dev" (dev-only — replace
with user-facing copy in your prototype). Data: Better Auth
sign-in/sign-up.

## 3. Workspace list — `/workspace` (entry dashboard)

Source: [app/workspace/page.tsx](../../apps/web/src/app/workspace/page.tsx)

```text
┌──────────────────────────────────────────────────────────────┐
│ Workspaces                                                   │
│ [ New workspace name            ] [ Create workspace ]       │
│ ⚠ error alert (when present)                                 │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Workspace name (link)   [role badge] [Archived badge]    │ │
│ │ [ New name ] [ Rename ] [ Archive ]                      │ │
│ └──────────────────────────────────────────────────────────┘ │
│ ┌ …one card per workspace… ┐                                 │
│ Loading… / No workspaces yet. Create your first one above.   │
└──────────────────────────────────────────────────────────────┘
```

| Region         | Needs                                                                                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create row     | Name input (sr-only label "New workspace name") + **Create workspace** button; Enter submits                                                                                  |
| Error          | Single alert line (`role="alert"`) reused for load/create/rename/archive failures                                                                                             |
| Workspace card | Name as **link** → `/workspace/:id`; role badge (owner/member/…); **Archived** badge when archived                                                                            |
| Rename         | Inline text input (placeholder "New name") + **Rename** button per card; unchanged/empty = no-op; rename is concurrency-checked server-side (`expectedUpdatedAt`)             |
| Archive        | **Archive** button per non-archived card. **GAP in current UI:** no restore button here (archived rows just show the badge) — decide in your prototype whether to add restore |
| States         | "Loading workspaces…" text; empty state "No workspaces yet. Create your first one above."                                                                                     |

Data: `GET/POST /workspaces`, `PATCH /workspaces/:id`,
`POST /workspaces/:id/archive` via `apiFetch`.

### Workspace home — `/workspace/:workspaceId` (frame only here)

Source: [app/workspace/[workspaceId]/page.tsx](../../apps/web/src/app/workspace/[workspaceId]/page.tsx)
renders the IDE `WorkspaceShell` **without a preselected project**
(it auto-picks your last opened project). For base-page prototyping,
this page needs: the site header (it is a non-IDE route), then the
**Overview surface** — the panels themselves (Projects, Product Brain,
Artifacts, Knowledge search, AI context, Agent run, Approvals) are
detailed in the Overview feature brief. Your base prototype should
reserve the exact same slot the IDE's Overview tab uses, so one design
serves both routes.

## 4. IDE shell frame — `/workspace/:wsId/projects/:prId`

This is the frame every feature lives in. Sources:
[shell/ide-shell.tsx](../../apps/web/src/components/ide/shell/ide-shell.tsx),
[shell/top-bar.tsx](../../apps/web/src/components/ide/shell/top-bar.tsx),
[shell/left-sidebar.tsx](../../apps/web/src/components/ide/shell/left-sidebar.tsx),
[editor/editor-area.tsx](../../apps/web/src/components/ide/editor/editor-area.tsx),
[activity/bottom-panel.tsx](../../apps/web/src/components/ide/activity/bottom-panel.tsx),
[status/status-bar.tsx](../../apps/web/src/components/ide/status/status-bar.tsx).

### 4.0 Full-frame layout sketch

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ TOP BAR (h-12)                                                              │
│ [Framelyt] [Workspace▾] [Project▾]  WS / Project / Tab    [...] [avatar▾]   │
├──────────┬──────────────────────────────────────────────────┬──────────────┤
│ LEFT     │ TAB BAR  [tab][tab●dirty][tab]        [Fullscreen] │  RIGHT DOCK  │
│ SIDEBAR  ├──────────────────────────────────────────────────┤  AI panel    │
│ (resĳable)│                                                  │  (resizable, │
│          │   EDITOR AREA (active tab)      │ SPLIT PANE      │   lg only)   │
│ FEATURES │                                   (optional)      │              │
│ nav      │                                                  │              │
│ ──────── │                                                  │              │
│ Explorer │                                                  │              │
│ Team     │                                                  │              │
│ Collab   │                                                  │              │
├──────────┴──────────────────────────────────────────────────┴──────────────┤
│ BOTTOM DOCK (resizable, optional): [Agent logs][Jobs][Activity][Diag.] ✕    │
├────────────────────────────────────────────────────────────────────────────┤
│ STATUS BAR: API: ok · in-process        Jobs: 3            Framelyt shell  │
└────────────────────────────────────────────────────────────────────────────┘
  Overlays: Command palette (Ctrl+K) · Global search (Ctrl+Shift+F)
  Modals: unsaved-changes confirm · profile menu · tab ⋯ menus
```

Frame rules your prototype must express:

- **Full viewport, no page scroll** (`h-dvh`); each region scrolls itself.
- **Resizable docks**: sidebar (left), AI panel (right), bottom dock —
  drag handles on every edge; widths/heights persist in session state;
  double-click resets (each handle has a reset). Min/max limits exist
  (`LAYOUT_LIMITS` in `features/ide/types/ide`).
- **Per-region error boundaries**: a crashing panel shows its own error
  slot instead of blanking the app (labels: top bar / sidebar / AI
  panel / bottom panel / status bar / editor).
- **Skip link** "Skip to editor" is the first Tab stop.
- **Responsive**: sidebar hidden below `md` (a "Show sidebar" button
  appears in its place); AI dock hidden below `lg`; split pane `lg` only.
- **Fullscreen focus mode**: hides sidebar + AI dock + bottom dock;
  Esc exits. Toggle in TopBar and at the tab-bar right edge.

### 4.1 TopBar (region spec)

| Element              | Needs                                                                                          | Behavior                                      |
| -------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Brand                | "Framelyt" wordmark                                                                            | Static                                        |
| Workspace selector   | Dropdown of your workspaces                                                                    | Switching routes to that workspace home       |
| Project selector     | Dropdown of projects in the workspace ("No project" placeholder on workspace route)            | Switching routes to that project's IDE        |
| Breadcrumb           | `Workspace / Project / [Documents /] Active tab` (md+ only); workspace segment links home      | Document tabs insert a **Documents** segment  |
| Search button        | Opens global search (Ctrl+Shift+F)                                                             | Hidden on xs                                  |
| Commands button      | Opens command palette                                                                          | Hidden below md                               |
| Notifications button | Label `Notifications (n)` where n = approvals awaiting decision                                | Opens bottom dock → Activity history tab      |
| AI panel toggle      | Show/Hide AI panel (aria-pressed)                                                              | Right dock                                    |
| Fullscreen toggle    | Fullscreen / Exit fullscreen (aria-pressed)                                                    | Frame-level                                   |
| Reset layout         | Restores default dock sizes/visibility                                                         | —                                             |
| Profile menu         | Avatar/name button → menu with user name+email, theme toggle, **shortcuts list**, **Sign out** | Esc/outside-click closes; sign-out → `/login` |

### 4.2 LeftSidebar (region spec)

| Block                  | Needs                                                                                                                                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FEATURES nav**       | 12 items (Overview, Research, Ideation, Canvas, Documents, Strategy, Requirements, Roadmaps, Tasks, Decisions, Analytics, Graph); active item highlighted; click opens/selects that section tab. _Contents of each studio = later feature briefs; the frame only needs the nav + active state._ |
| **ProjectExplorer**    | Grouped tree (13 groups), expand/collapse, keyboard arrows, row ⋯ menus, create buttons — detailed in doc 01 §3.2; frame needs a scrollable, collapsible region                                                                                                                                 |
| **TeamPanel**          | "Teams" section (create team, invite, members) — feature detail later                                                                                                                                                                                                                           |
| **CollaborationPanel** | Per-target slots stack (presence → comments → reviews → … → preferences) — feature detail later; frame needs scrollable stacked slots + Focus Mode toggle                                                                                                                                       |
| Footer                 | "Hide sidebar" button; when hidden, a floating "Show sidebar" button replaces the rail                                                                                                                                                                                                          |

### 4.3 TabBar + EditorArea frame

| Element           | Needs                                                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tab strip         | Draggable tabs (reorder by drag), active elevated, **dirty dot** + sr-only "(unsaved changes)", pin/unpin, close ✕ per tab                          |
| Close flows       | Closing a dirty tab → "Unsaved changes" dialog: _Save and close_ / _Discard and close_ (red) / _Cancel_ (autofocus); close-others → its own confirm |
| Fullscreen button | Right edge of the tab row ("Fullscreen"/"Exit fullscreen")                                                                                          |
| Split pane        | Optional right pane (resizable divider) showing the previously active tab; artifact tabs only; empty hint text when nothing to split                |
| Empty state       | "No tab open" + guidance text (sidebar/explorer)                                                                                                    |
| Mounting rule     | Inactive artifact editors stay mounted (keep-alive) so unsaved text survives tab switches — preserve in prototype behavior                          |

### 4.4 Bottom dock (frame)

Tabs: **Agent logs** · **Background jobs** · **Activity history** ·
**Diagnostics**; refresh button (Activity), close button. Resizable
height. Tab _contents_ are feature-level details for later briefs; the
frame needs tab bar + scrollable content region + open/close plumbing
(TopBar Notifications lands here; StatusBar clicks land here too).

### 4.5 StatusBar

Left: **API status** chip (`checking`/`ok`/`degraded`/`unreachable`) +
queue kind (`worker` = BullMQ, `in-process`) — click opens Diagnostics.
Middle/right: **Jobs count** — click opens Background jobs. Far right:
"Framelyt shell" marker. `aria-label="Status bar"`.

### 4.6 Right dock — AI panel frame (contents later)

Frame needs: resizable right rail (`lg`+ only), toggle from TopBar
(Ctrl+J — see §7 inconsistency), show/hide animation-free mount.
Interior (chat mode, model selector, history, composer, approval/plan
cards) is specified in the AI-assistant feature brief.

### 4.7 Overlays

| Overlay                | Trigger                       | Needs                                                                                                                                                                                                                          |
| ---------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Command palette        | Ctrl/Cmd+K or TopBar Commands | Dialog `aria-label="Command palette"`: filter input + grouped command list, arrow-key navigation, live-built items (open/create/duplicate/rename, jump tabs/projects)                                                          |
| Global search          | Ctrl+Shift+F or TopBar Search | Dialog `aria-label="Global search"`: query input, results list (`Search results`), **preview pane** (hit title + Source), loading skeleton (`Loading search results`); Enter opens hit (cross-project routes + auto-opens tab) |
| Profile menu           | TopBar avatar                 | §4.1                                                                                                                                                                                                                           |
| Unsaved-changes dialog | Closing dirty tab(s)          | §4.3                                                                                                                                                                                                                           |

### 4.8 Keyboard shortcuts (frame-level)

Ctrl/Cmd+K palette · Ctrl+Shift+F search · Ctrl+S save active artifact ·
Ctrl+W close tab · Ctrl+Tab / Ctrl+Shift+Tab cycle tabs · Ctrl+B sidebar ·
Alt+1…9 jump to tab · Esc close dialog / exit fullscreen ·
Alt+C focus comment composer · Alt+R toggle review inbox.

**Known inconsistency to fix in redesign:** the profile menu lists
"Ctrl+J — Toggle AI panel", but the handler in `ide-shell.tsx` binds
Ctrl+J to the **bottom panel** (`toggleBottom`). Pick one behavior and
make menu + handler agree.

### 4.9 IDE gate states (project route wrapper)

Before the shell mounts, the project page proves access
([projects/[projectId]/page.tsx](../../apps/web/src/app/workspace/[workspaceId]/projects/[projectId]/page.tsx)):

| State                 | Needs                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Loading               | Skeleton mirroring the frame (top bar strip, sidebar block, content lines, right dock block, status strip) + sr-only "Opening project…" |
| 401                   | "Sign in required" block + link to `/login`                                                                                             |
| 404 / wrong workspace | "Project not found" block + "Back to workspace" link                                                                                    |
| Other error           | Message (`role="alert"`) + **Try again** (reload) button                                                                                |

## 5. Public share page — `/share/:token`

Source: [app/share/[token]/page.tsx](../../apps/web/src/app/share/[token]/page.tsx).
No login; the token is the capability (also logged server-side).

```text
┌──────────────────────────────────────┐
│ SHARED · <kind> · <access> access    │
│ <resource title>                     │
│ <plain-text content, pre-wrap>       │
│   — or — "No readable content."      │
└──────────────────────────────────────┘
States: "Loading shared resource…"
        "Link unavailable" (invalid / expired / revoked)
```

Needs: narrow centered column (`max-w-2xl`); eyebrow line (kind + access),
title (`data-testid="shared-resource-title"`), content block
(`shared-resource-content`); three states (loading / ok / unavailable)
on `data-testid="shared-resource-page"`. Data:
`previewSharedResource(token)` from `lib/api/collaboration.ts`.

## 6. Settings — `/settings` (target spec; page is a stub today)

**As-built:** static stub — heading + "Workspace settings land with
their features." (linked from the site header).

**What it needs to become** (derived from features that already exist
elsewhere — your prototype can consolidate them here):

| Group                     | Needs (from existing surfaces)                                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                   | Profile name/email (currently in TopBar menu), theme toggle, sign out                                                                                                                              |
| Collaboration preferences | Today inside the sidebar CollaborationPanel slot: presence visibility on/off, quiet hours (start/end UTC), muted notification kinds, default reviewers + default due days, saved dashboard filters |
| Shortcuts                 | The IDE shortcut list (§4.8) as a readable reference                                                                                                                                               |
| Workspace admin           | Member list + roles, guest grants, share links (today in TeamPanel/Share slot) — decide split between Settings page vs sidebar panels                                                              |

## 7. Data needs (base frame)

| Surface               | Data                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| Site header           | Session (for Login link state), theme preference                                                  |
| Workspace list/home   | `use-ide-workspaces`, `use-ide-projects` (`GET /workspaces`, projects CRUD/archive)               |
| TopBar                | Workspaces + projects (above), pending-approvals count (`use-ide-approvals`), session user        |
| Sidebar/explorer      | Artifacts + entities (`use-ide-artifacts`, `use-ide-brain`), documents list (`use-ide-documents`) |
| StatusBar/bottom dock | Diagnostics (API status, queue kind), background jobs, activity (`use-ide-activity`)              |
| Palette/search        | Artifacts, documents, entities, projects, tabs (session)                                          |
| Share page            | Public preview by token (no session)                                                              |

## 8. Merge-safety checklist (keep these hooks)

E2E tests drive the UI by these; renaming them breaks suites:

- `aria-label`s: `IDE shell`, `Project sidebar`, `Feature navigation`,
  `Project explorer`, `Editor`, `Bottom panel`, `Status bar`,
  `Command palette`, `Global search`, `AI assistant panel`,
  `ide-workspace-select`, `ide-project-select`, `ide-editor-region` (skip-link target)
- `data-testid`s on base frame: `shared-resource-page`,
  `shared-resource-title`, `shared-resource-content`
- Shortcut keys in §4.8 and route URLs (`/login`, `/workspace`,
  `/workspace/:id`, `/workspace/:wsId/projects/:prId`, `/share/:token`)

## 9. Explicitly out of scope for this brief

Studio interiors (Overview panels, Research, Ideation, Canvas,
Documents, Requirements, Roadmaps, Tasks, Graph), collaboration panel
slot contents, and the AI chat interior — each gets its own brief in
the next steps, in the order you choose. The base frame above is
designed so those briefs only fill named regions.
