# 01 — Page & Navigation Flow Map (as-built)

_Scope: what the Framelyt web UI actually is today — every route, the IDE
shell, all feature sections ("studios"), panels, and dialogs — traced to
the code so UI design work starts from reality. Gaps and stubs are marked
**GAP**. Snapshot date: 2026-12-26. Web app root: `apps/web/src`._

How to read this doc:

- **Routes** are real URL pages (Next.js app router, 7 total).
- **Tabs** are in-IDE "pages": almost everything past the workspace list
  lives inside one IDE shell and opens as editor tabs, not new URLs.
- **Panels** are docked surfaces (sidebar bottom, right AI dock, bottom
  dock) that stay visible across tabs.
- File paths are repo-relative; studio components live under
  `apps/web/src/components/ide/`.

## 1. Site map — the 7 routes

```mermaid
flowchart TD
  Landing["/ — landing"] --> Login["/login — sign-in / sign-up"]
  Login -->|"signed in, redirects to"| WsList["/workspace — workspace list"]
  WsList -->|"open workspace"| WsHome["/workspace/:workspaceId — workspace home"]
  WsHome -->|"open project"| Ide["/workspace/:wsId/projects/:prId — IDE shell"]
  Landing --> WsList
  Ide -.->|"breadcrumb / selectors"| WsHome
  Ide -->|"create share link"| Share["/share/:token — public preview, no login"]
  Settings["/settings — stub"] -.->|"site header link"| WsList
```

All routes share the site header from [layout.tsx](../../apps/web/src/app/layout.tsx)
— nav links **Framelyt** (`/`), **Workspace** (`/workspace`), **Settings**
(`/settings`, stub), **Login** (`/login`), plus a theme toggle. The IDE
route hides this header and owns the full viewport (`h-dvh`, no page
scroll) via `IdeChrome`.

| Route                             | File                                                        | Purpose                                                                                           | Key actions                                                               | Data                                  |
| --------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------- |
| `/`                               | `app/page.tsx`                                              | Landing + API health check                                                                        | None (health probe widget)                                                | Health endpoint                       |
| `/login`                          | `app/login/page.tsx`                                        | Sign-in ⇄ sign-up toggle                                                                          | Name/email/password, submit → `/workspace`                                | Better Auth session                   |
| `/workspace`                      | `app/workspace/page.tsx`                                    | Your workspaces list                                                                              | Create workspace, rename (inline draft), archive/restore, open one        | `GET/POST/PATCH /workspaces`, archive |
| `/workspace/:workspaceId`         | `app/workspace/[workspaceId]/page.tsx`                      | Workspace home = Overview panels with **no project preselected** (auto-picks last opened project) | Same Overview actions (create project/entity/artifact, approvals, ask AI) | Workspace hooks (see §9)              |
| `/workspace/:wsId/projects/:prId` | `app/workspace/[workspaceId]/projects/[projectId]/page.tsx` | **The IDE** (gated, see §8 states)                                                                | Everything in §§3–7                                                       | Workspace + project fetch gate        |
| `/settings`                       | `app/settings/page.tsx`                                     | **GAP — stub page** ("Workspace settings land with their features")                               | None                                                                      | —                                     |
| `/share/:token`                   | `app/share/[token]/page.tsx`                                | Public read-only preview of a shared artifact/entity/project                                      | None (read-only)                                                          | `previewSharedResource(token)`        |

## 2. IDE anatomy

```mermaid
flowchart TD
  TopBar["TopBar — workspace/project selectors, breadcrumb, Search, Commands, Notifications, AI toggle, Fullscreen, Reset layout, profile menu"] --> Shell["IDE shell"]
  Side["LeftSidebar — 12 FEATURES + ProjectExplorer + TeamPanel + CollaborationPanel"] --> Shell
  Tabs["TabBar + EditorArea — section / artifact / entity / research tabs, split pane, fullscreen"] --> Shell
  AiDock["Right dock — AI AssistantPanel (chat, history, approvals, plans)"] --> Shell
  Bottom["BottomPanel — Agent logs / Background jobs / Activity history / Diagnostics"] --> Shell
  Status["StatusBar — API status, queue, jobs count"] --> Shell
  Palette["Command palette (Ctrl+K)"] -.-> Tabs
  Search["Global search (Ctrl+Shift+F)"] -.->|"jump to hit"| Tabs
```

Shell frame: [ide-shell.tsx](../../apps/web/src/components/ide/shell/ide-shell.tsx)
(resizable panels, sidebar/AI-panel toggles, mobile collapse, fullscreen
focus mode). Keyboard shortcuts (also listed in the profile menu):
Ctrl/Cmd+K palette · Ctrl+Shift+F search · Ctrl+S save · Ctrl+W close tab ·
Ctrl+Tab next tab · Ctrl+B sidebar · Ctrl+J AI panel · Alt+1…9 switch tab ·
Esc close dialog · Alt+C focus comment composer · Alt+R review inbox.

### 2.1 TopBar

File: [shell/top-bar.tsx](../../apps/web/src/components/ide/shell/top-bar.tsx)

- **Workspace selector** — switching routes to that workspace home.
- **Project selector** — switching routes to that project's IDE.
- **Breadcrumb** — workspace name / project name / active tab title
  (document tabs insert a "Documents" segment). Workspace name links home.
- **Search** button (Ctrl+Shift+F), **Commands** button (Ctrl+K).
- **Notifications (n)** — count = approvals awaiting decision; opens the
  bottom panel on Activity history.
- **Show/Hide AI panel**, **Fullscreen**, **Reset layout**.
- **Profile menu** — user name/email, theme toggle, shortcut list, Sign out.

### 2.2 TabBar + EditorArea

Files: [editor/tab-bar.tsx](../../apps/web/src/components/ide/editor/tab-bar.tsx),
[editor/editor-area.tsx](../../apps/web/src/components/ide/editor/editor-area.tsx)

- Tabs: drag to reorder, dirty dot for unsaved changes, pin/unpin, close;
  closing a dirty tab asks via an "Unsaved changes" dialog
  (Save and close / Discard and close / Cancel); close-others has its own confirm.
- Artifact tabs stay **mounted** while inactive (unsaved text survives switching).
- **Split pane** (right side, resizable): shows the previously active tab —
  artifact tabs only.
- **Fullscreen** button hides sidebar + AI dock.
- Empty state: "No tab open" — directs users to the sidebar/explorer.

### 2.3 BottomPanel (dock under the editor)

File: [activity/bottom-panel.tsx](../../apps/web/src/components/ide/activity/bottom-panel.tsx)
— tabs: **Agent logs**, **Background jobs**, **Activity history**
(recent artifact changes + project events; refresh button), **Diagnostics**.
Opened from TopBar Notifications or the StatusBar; closable.

### 2.4 StatusBar

File: [status/status-bar.tsx](../../apps/web/src/components/ide/status/status-bar.tsx)
— API status (checking/ok/degraded/unreachable) + queue kind
(worker/in-process) → opens Diagnostics; background-jobs count → opens
Jobs tab; static "Framelyt shell" marker.

### 2.5 Command palette & global search

- **Palette** ([commands/command-palette.tsx](../../apps/web/src/components/ide/commands/command-palette.tsx),
  Ctrl+K): dynamic command list built from live data — open/create/duplicate/
  rename artifacts, documents, canvases, entities; jump between tabs and
  projects; focus the chat composer. Keyboard-navigable (`aria-activedescendant`).
- **Global search** ([search/global-search.tsx](../../apps/web/src/components/ide/search/global-search.tsx),
  Ctrl+Shift+F): workspace-wide hits (projects, entities, knowledge) with a
  **result preview pane** (title + source). Cross-project hits route to the
  right project and auto-open the tab on arrival.

## 3. Left sidebar — FEATURES nav, explorer, teams, collaboration

File: [shell/left-sidebar.tsx](../../apps/web/src/components/ide/shell/left-sidebar.tsx)

### 3.1 FEATURES (12 sections → section tabs)

Overview · Research · Ideation · Canvas · Documents · Strategy ·
Requirements · Roadmaps · Tasks · Decisions · Analytics · Graph

Clicking opens a `section:` **tab** in the editor (active state highlighted).
Canvas additionally reveals the explorer's Canvas group. What each section
tab actually renders is in §5 (4 of the 12 are placeholders today — GAP).

### 3.2 ProjectExplorer

File: [explorer/project-explorer.tsx](../../apps/web/src/components/ide/explorer/project-explorer.tsx)

A grouped tree of the project's real artifacts and Product-Brain entities.
Groups (in order): **Product Overview, Research, Ideation, Canvas,
Documents, Strategy, Requirements, Roadmaps, Tasks, Decisions,
Presentations, Analytics, Features** — each group maps to artifact/entity
types (e.g. Requirements group → `REQUIREMENT` entities, Analytics →
`METRIC`, Features → `FEATURE`).

- Group headers expand/collapse; rows are keyboard-navigable (arrow keys).
- Row **⋯ menu**: rename, duplicate (artifacts), archive/restore, favorite.
- Clicking a row opens an artifact or entity tab (§4).
- **Create flows live here**: "New document" (type picker + template
  picker with template preview) and canvas creation (separate
  `canvas-create-menu.tsx`: freeform vs structured diagram kinds).
- Search box filters rows; empty state tells users to create via Ctrl+K.

### 3.3 TeamPanel

File: [collaboration/team-panel.tsx](../../apps/web/src/components/ide/collaboration/team-panel.tsx)
— "Teams" section under the explorer: create a team, invite by email with
role picker, member list. (Team = grouping inside the workspace;
membership removal also force-disconnects realtime, 3.15.23.)

### 3.4 CollaborationPanel

File: [collaboration/collaboration-panel.tsx](../../apps/web/src/components/ide/collaboration/collaboration-panel.tsx)
— the per-target collaboration stack. Target = the active artifact, or the
active entity resolved via `resolve-target` (Requirements/Decisions/Tasks/
Projects). Slots (by `data-testid`):

| Slot                        | Contains                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collab-presence-slot`      | Live peers in the current room (`presence-peer` rows), your presence-visibility toggle lives in Preferences                                        |
| `collab-comments-slot`      | Threaded comments composer + threads, replies, resolve, @mention suggestions (`collab-comment-input`, `collab-comment-post`, `mention-suggestion`) |
| `collab-reviews-slot`       | Review requests: create (title + reviewer picker), submit/start/approve/request-changes/reject/cancel, status chips incl. stale marker             |
| `collab-review-inbox-slot`  | Unified Review Inbox (reviews awaiting you)                                                                                                        |
| `collab-share-slot`         | Share links (create/revoke, token shown once), guest access grants                                                                                 |
| `collab-activity-slot`      | Activity feed for this target (actor + time, from the audit log)                                                                                   |
| `collab-dashboard-slot`     | Team dashboard widgets (my tasks, pending reviews, blockers, deadlines, recent changes, agent activity)                                            |
| `collab-assistant-slot`     | Deterministic collaboration assistant presets (summarize discussion, pending approvals, handoff…)                                                  |
| `collab-team-context-slot`  | Team context: owner, pending decisions, active tasks for the target's project                                                                      |
| `collab-notifications-slot` | Notification inbox (bell list, unread count, mark read)                                                                                            |
| `collab-preferences-slot`   | Your collaboration preferences (presence visibility, quiet hours, muted notification kinds, default reviewers/due days, saved dashboard filters)   |
| `collab-focus-toggle`       | Focus Mode switch — hides the dashboard/share/assistant/activity/prefs/inbox slots for a single-artifact view                                      |

## 4. Tab kinds & editor registry

File: [editor/registry.ts](../../apps/web/src/components/ide/editor/registry.ts) —
artifact type → editor kind. `DIAGRAM` and `CANVAS` → canvas editor;
an artifact **with a Document row always opens the rich-text document
editor** regardless of type; everything else (`ROADMAP`, `PRESENTATION`,
`REPORT`, `DATASET`, plain `DOCUMENT`) → generic text editor (**GAP**:
dedicated roadmap/slide editors are labelled "arrives later" in the registry).

| Tab kind | ID pattern             | Renderer                                                           | Notes                                                             |
| -------- | ---------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Section  | `section:<Name>`       | Studio workspace (see §5) or placeholder text                      | Double-clicking a sidebar section is the main entry               |
| Artifact | `artifact:<id>`        | CanvasStudio / DocumentEditor / GenericArtifactEditor per registry | Kept mounted while inactive                                       |
| Entity   | `entity:<id>`          | **EntityPreview — read-only**                                      | **GAP**: entities are viewed here but edited inside studio panels |
| Research | `research:<sessionId>` | ResearchWorkspace bound to that session                            | Opened from explorer/research flows                               |

## 5. The 12 FEATURES sections (studios)

Section-tab dispatch lives in `editor-area.tsx`. **Real workspaces exist
for 7 sections; Canvas, Documents, Strategy, Decisions, Analytics section
tabs today render placeholder text** ("This section arrives with its own
feature phase…") — their content is reached via explorer artifact/entity
tabs instead. **GAP** for UI planning.

### 5.1 Overview — `WorkspaceShell`

The default tab (also the whole `/workspace/:id` page). File:
[workspace-shell.tsx](../../apps/web/src/components/ide/workspace-shell.tsx).
Stacked panels:

- **Projects** — create project; per-project status, archive/restore.
- **Product Brain** — create entities by type (Insight, Requirement,
  Decision, Metric, Feature…) with title/body; lists the project brain.
- **Artifacts** — create artifact (title/content).
- **Knowledge search** — workspace search box + hits.
- **AI context** — build context pack from a prompt.
- **Agent run** — ask the agent (prompt → run).
- **Approvals** — list approval requests with note + approve/reject/revise
  actions (self-approval blocked server-side when restricted).

Data: IDE hooks (§9). Entry: sidebar "Overview", workspace home, palette.

### 5.2 Research — Research Studio

File: [research/research-workspace.tsx](../../apps/web/src/components/ide/research/research-workspace.tsx)
(also serves `research:` tabs). Layout: **Research navigator** (left) +
**workbench** (center).

- Navigator: session title + research **question**, capability picker,
  scope fields (geographic / industry / time), scope boundaries, create.
- Workbench: active session title; **capture source from URL** (URL +
  trust picker), source list with kind/trust/title/URL/publisher filters,
  **source comparison**, findings/evidence flow.
- **Compare investigations**: pick session A vs B side by side.
- Sub-panels (files in `research/`): Research artifacts, Research
  branches, Critic challenges, Execution activity, Continuous monitors,
  Synthesis reports, Verification, Research agent panel.

Entry: sidebar "Research", research tabs from explorer. Data:
`lib/api/research.ts` + `lib/api/research-extensions.ts`.

### 5.3 Ideation — Ideation Studio

File: [ideation/ideation-workspace.tsx](../../apps/web/src/components/ide/ideation/ideation-workspace.tsx).
Layout: **navigator** + **workbench**.

- Navigator ("Capture idea"): title, raw description, problem area,
  target audience, constraints; idea list below.
- Workbench: selected-idea header, constraints list, saved clarifications,
  **Clarify with AI** (question preview → save answers), assumptions preview.
- Sub-panels: Branches and variants, Idea concepts, Evaluate concepts,
  Validate concepts, History/decisions/collaboration, Canvas/evidence/
  conversion (integrations).

Entry: sidebar "Ideation". Data: `lib/api/ideation.ts`.

### 5.4 Canvas — Canvas Studio (via artifact tabs; section tab is placeholder)

File: [canvas/canvas-studio.tsx](../../apps/web/src/components/ide/canvas/canvas-studio.tsx)
(~20 files in `canvas/`). Opened from explorer Canvas group or palette.

- **Elements palette** (left), **freeform canvas** surface (or structured
  diagram renderer with connection handles), **inspector** (selected
  element content/label field), selection bar, snap guides, minimap,
  zoom controls, toolbar (tools, add shape, grouping/convert).
- Dialogs: template gallery, canvas-from-artifact, AI generate, convert
  (freeform ↔ structured), export, link picker, embed.
- Panels: AI canvas editing, Canvas critique, Canvas history, canvas
  comments, studio status (save state).
- Presentation mode ("Exit presentation"); embed button/renderer for
  embedding elements into documents.
- Collaboration: live peer cursors/selection rings; element edits sync
  without reload (Yjs). Product cards render linked entities on canvas.

Entry: explorer Canvas group → artifact tab (kind `canvas` in registry).
Data: `lib/api/canvas.ts`.

### 5.5 Documents — Document Editor (via artifact tabs; section tab is placeholder)

File: [document/document-editor.tsx](../../apps/web/src/components/ide/document/document-editor.tsx).
Rich-text (Tiptap, `tiptap document-body`) collaborative editor.

- Editor toolbar (marks, blocks, links), document outline panel,
  selection toolbar (floating, on text selection).
- **Find and replace** bar; **export format** picker; **import file**;
  keyboard-shortcuts dialog; save-status indicator (autosave).
- **Evidence** panel and **Document updates** panel (collaborative/AI
  edit stream); AI edit suggestion with accept flow, **AI action** +
  instruction input; **side-by-side comparison** view for suggestions.
- Generate-document dialog (AI from prompt/template), convert-to-diagram
  button (document → canvas).

Entry: any artifact with a Document row (explorer Documents group,
"New document" with template). Data: `lib/api/documents.ts` (+ realtime
doc sync). Collaboration: live cursors, comments panel target = artifact.

### 5.6 Strategy — placeholder section

No workspace component. **GAP**: reached only as explorer "Strategy"
group items (artifacts/entities → generic editor or entity preview).
Strategy entities also appear inside Overview's Product Brain panel.

### 5.7 Requirements — Requirements Studio

File: [requirements/requirements-workspace.tsx](../../apps/web/src/components/ide/requirements/requirements-workspace.tsx).
Layout: **navigator** (new-requirement form + requirement list) +
**workbench** (selected requirement). 19 sub-panels in `requirements/`:

Requirement detail (editor) · Capture and generate · Hierarchy ·
Dependencies · Traceability matrix · Quality analysis · Prioritization ·
Impact analysis · Requirement review · Requirement branches ·
Requirement baselines · Requirement history · Requirement comments ·
Duplicate and conflict scan · Scope warnings · Bulk operations ·
Saved filters · Requirements export · Requirement agent tools.

Entry: sidebar "Requirements". Data: `lib/api/requirements.ts`.
Collaboration target: entity tabs get the full comment/review panel
(3.15.22 cross-studio).

### 5.8 Roadmaps — Roadmap Studio

File: [roadmaps/roadmaps-workspace.tsx](../../apps/web/src/components/ide/roadmaps/roadmaps-workspace.tsx).
Three-column layout: **Roadmap explorer** (search + new-roadmap title) ·
**Roadmap items** (list; new item title/type/parent) · **Roadmap item
editor** (title/status/priority…). 16 sub-panels in `roadmaps/`:

Roadmap creation · Roadmap views (+ static views, graph/gantt views) ·
Roadmap schedule · Milestone and readiness · Roadmap dependencies ·
Roadmap item links · Capacity planning · Roadmap prioritization ·
Roadmap risks · Roadmap scenarios · Roadmap lifecycle · Roadmap impact ·
Roadmap export and sharing · AI roadmap assistant · Roadmap agent ·
roadmap collaboration (comments on items).

Entry: sidebar "Roadmaps". Note: `ROADMAP`-type _artifacts_ open the
generic editor (§4) — the studio works on Roadmap entities. Data:
`lib/api/roadmaps.ts`.

### 5.9 Tasks — Execution Studio

File: [tasks/execution-studio.tsx](../../apps/web/src/components/ide/tasks/execution-studio.tsx)
(+ `task-editor-panel.tsx`). Layout: **Execution Explorer** rail (left),
studio header, **Progress** and **Risks** summaries, **Sprints**
(sprint selector), **Execution Agent** panel, task creation (title,
**task template**, **capture from requirement**), **AI decomposition**,
**Backlog** with filter, **Possible duplicates** scan, task detail
editor, execution runs/activity.

Entry: sidebar "Tasks". Data: `lib/api/tasks.ts`. Concurrency: task
edits are version-checked (OCC) — same-field conflicts surface as
structured conflict DTOs, never silent last-write-wins (3.15.10).

### 5.10 Decisions — placeholder section

No workspace component. **GAP**: decisions are `DECISION` entities —
created in Overview → Product Brain, listed in the explorer Decisions
group, opened read-only via EntityPreview, and edited through studio
panels (Requirements review/impact, Ideation history/decisions).
Decision entities _do_ get the full collaboration panel (3.15.22).

### 5.11 Analytics — placeholder section

No workspace component. **GAP**: analytics = `METRIC` entities in the
explorer Analytics group → EntityPreview; graph Analyze mode (§5.12)
carries the analysis UI today.

### 5.12 Graph — Impact Graph

File: [graph/graph-explorer.tsx](../../apps/web/src/components/ide/graph/graph-explorer.tsx)
(+ inspector, canvas, node types, 7 mode panels). Header: "Impact Graph"

- mode tabs. **Modes**: Explore · Trace · Analyze · Scenario · Compare ·
  Proposals · History (plus an AI **Assistant** panel).

* Explore: canvas of nodes/edges, **search nodes**, **filter by kind**,
  **Impact Lens**, focus path, saved views/bookmarks, origin dismiss,
  export graph.
* Inspector panel for the selected node; "open in graph" buttons appear
  on entities elsewhere (`open-in-graph-button.tsx`).
* Mode panels (`graph-panel-*.tsx`): analyze, assistant, compare,
  history, proposals (change proposals over the graph), scenario, trace.

Entry: sidebar "Graph". Data: `lib/api/graph.ts`.

## 6. Right dock — AI AssistantPanel

File: [assistant/assistant-panel.tsx](../../apps/web/src/components/ide/assistant/assistant-panel.tsx)
(toggled by TopBar button or Ctrl+J; hidden in fullscreen).

- Chat surface: mode switch (Chat mode), **model selector**, message
  list (markdown bubbles), composer ("Chat input"), regenerate, retry.
- **Chat history**: past-chats list with search, new chat (title),
  rename, delete (confirm), "show archived chats".
- **Context token usage** meter.
- Rich cards inside the stream: **plan cards** (agent plans),
  **run results**, **artifact previews**, and **approval cards**
  (select an approval to review it — approve/reject inline).
- Distinct from the deterministic _collaboration_ assistant (§3.4 slot),
  which summarizes recorded team activity and never invents decisions.

Data: `lib/api/chat.ts`, `lib/api/agent.ts`, `lib/api/approvals.ts`.

## 7. Navigation flows

**F1 — First-run:** `/` landing → site header **Login** → `/login`
(sign-up mode: name/email/password) → redirects to `/workspace`.

**F2 — Open a project:** `/workspace` list → click a workspace →
`/workspace/:id` (Overview panels; last-opened project preselected) →
pick/open a project → `/workspace/:wsId/projects/:prId` IDE (gated, §8)
→ sidebar FEATURES or explorer to open tabs.

**F3 — Sidebar → studio:** FEATURES button → `section:` tab → studio
workspace (§5) or placeholder text for Canvas/Documents/Strategy/
Decisions/Analytics.

**F4 — Explorer → editor:** explorer row click → artifact tab (canvas /
document / generic editor by registry) or entity read-only preview.
Row ⋯ menu: rename, duplicate, archive/restore, favorite.

**F5 — Jump-to:** Ctrl+K palette (commands + open items) or
Ctrl+Shift+F global search (preview pane → open; cross-project hits
route and auto-open). TopBar contains Search/Commands buttons too.

**F6 — Share link lifecycle:** CollaborationPanel → Share slot → create
link (token URL shown once) → anyone (no login) opens `/share/:token`
→ read-only preview → owner revokes → same URL shows "Link unavailable".

## 8. Auth & gating states

- **IDE route gate** ([projects/[projectId]/page.tsx](../../apps/web/src/app/workspace/[workspaceId]/projects/[projectId]/page.tsx)):
  skeleton while checking → 401 shows a "Sign in required" block
  (link to `/login`) → 404 (or project in wrong workspace) shows
  "Project not found" (link back to workspace) → other errors show a
  retry block. Content renders only after the backend proves access.
- **Share page states**: loading → content (kind + access badge, title,
  plain-text content) or "Link unavailable" for invalid/expired/revoked.
- **Everywhere else**, outsiders get backend 404s (never permission
  leaks) — e.g. a removed member's next API call 404s and their live
  socket is dropped (3.15.23).

## 9. Data layer (what each surface consumes)

Two layers: page/hook-level `apiFetch` (`lib/api-client.ts`) and typed
clients in `lib/api/`.

**IDE hooks** (`apps/web/src/features/ide/hooks/`):

| Hook                     | Feeds                                               | Endpoints (shape)                                            |
| ------------------------ | --------------------------------------------------- | ------------------------------------------------------------ |
| `use-ide-workspaces`     | TopBar selector, workspace list                     | `GET /workspaces`                                            |
| `use-ide-projects`       | TopBar selector, Overview Projects                  | `GET/POST /workspaces/:id/projects`, archive/restore         |
| `use-ide-artifacts`      | Explorer, palette, Overview                         | `GET/POST /projects/:id/artifacts`, rename/duplicate/archive |
| `use-ide-documents`      | Document tabs, breadcrumb segment                   | Project documents                                            |
| `use-ide-brain`          | Explorer entity groups, Product Brain               | `GET/POST /projects/:id/entities`, archive/restore           |
| `use-ide-approvals`      | TopBar count, Overview Approvals, AI approval cards | `GET /projects/:id/approvals`, act                           |
| `use-ide-knowledge`      | Overview search/context/agent-run                   | Search, context build, agent ask                             |
| `use-ide-assistant`      | AI AssistantPanel                                   | Chat conversations/runs                                      |
| `use-ide-activity`       | BottomPanel activity                                | Project activity                                             |
| `use-explorer-favorites` | Explorer favorites                                  | Local/preferences-backed                                     |

**Typed clients** (`apps/web/src/lib/api/`): `artifacts`, `documents`,
`canvas`, `research`, `research-extensions`, `ideation`, `requirements`,
`roadmaps`, `tasks`, `graph`, `chat`, `agent`, `approvals`, `search`,
`context`, `activity`, `collaboration` (comments, reviews, shares,
guests, notifications, preferences, dashboards, assistant, agent
workflows, presence — also powers the public share page),
`workspace-actions`.

## 10. Gaps & stubs (for UI planning)

1. `/settings` is a stub page; user/collaboration preferences live in the
   sidebar CollaborationPanel instead.
2. Section tabs **Canvas, Documents, Strategy, Decisions, Analytics**
   render placeholder text — content is reached via explorer tabs.
3. **Entity tabs are read-only previews**; entity editing happens only
   inside studio panels.
4. `ROADMAP` / `PRESENTATION` / `REPORT` / `DATASET` artifacts open the
   generic text editor (dedicated editors labelled "arrives later").
5. Landing `/` is a foundation/health-check page, not a product landing.
6. Research tabs exist (`research:<sessionId>`) but have no dedicated
   collaboration target (presence/comments are artifact/entity scoped).

## Verification notes

Every route, section, tab kind, panel, and testid above was traced to
its file under `apps/web/src` (route `page.tsx` files, `shell/`,
`editor/registry.ts`, per-studio `*-workspace.tsx` and `*-panel.tsx`
files, `lib/api/` clients, `features/ide/hooks/`). Nothing in this map
is aspirational — gaps are labelled where the UI does not yet exist.
