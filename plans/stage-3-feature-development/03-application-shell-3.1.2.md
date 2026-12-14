# Subphase 3.1.2 — Application Shell

Status: Locked (user sent the text Dec 14, 2026). Builds on 3.1.1 (hooks, context, project route).
Overview: `01-ide-workspace-3.1-overview.md`.

## Goal

Build the real IDE frame: top bar, left sidebar, center tabs, right AI panel, bottom panel, status bar. Full screen. No overflow, no overlap, no broken navigation. Everything visible works through existing Stage 2 APIs. Placeholders say so plainly.

## Locked scope

1. **Root layout fix (`app/layout.tsx`).** The centered `max-w-5xl` column goes away. The shell owns the viewport height: `h-dvh flex flex-col overflow-hidden` on the body wrapper. Other pages (home, login, settings, workspace list) keep a readable centered width through their own container. The global header stays for non-IDE pages only; the IDE route hides it and gets its own in-shell top bar.
2. **Top navigation (`components/ide/shell/top-bar.tsx`).** Workspace selector (list from `GET /workspaces`, switching navigates), project selector (list from `GET /workspaces/:id/projects`, switching navigates to the project route), breadcrumbs (Workspace / Project / active tab), global search button slot (opens the palette shell from 3.1.6; 3.1.7 wires the endpoint), command palette trigger button (Ctrl/Cmd+K, real dialog arrives in 3.1.6 — in 3.1.2 the button is labeled and focusable but the dialog does not exist yet), notifications button (count from pending approvals; click opens the bottom panel activity tab), profile menu (session name/email from `useSession`, theme toggle, sign out).
3. **Left sidebar (`components/ide/shell/left-sidebar.tsx`).** Project explorer slot, feature navigation (the 11 sections, real buttons that open center tabs), favorites slot (empty state: "No favorites yet. Star an item in the explorer."), recent artifacts (latest updated artifacts of the active project, click opens a tab — artifact content editing stays 3.1.4; 3.1.2 opens a read-only preview tab). Collapse button on desktop, hidden behind a toggle on small screens.
4. **Center workspace (`components/ide/editor/editor-area.tsx` + `tab-bar.tsx`).** Editor tabs keyed by real ids (`section:<name>`, `artifact:<id>`, `entity:<id>`). Artifact tabs in 3.1.2 show read-only title, type, version, and status (no content editor yet — 3.1.4). Empty state when no tab is open: clear message plus shortcuts. Split-editor foundation: a `split` state flag and an empty second pane slot labeled "Split editor arrives in a later step" — no fake split behavior.
5. **Right panel (`components/ide/assistant/assistant-panel.tsx`).** Ask / Plan / Agent selector (real state in context), conversation history (local messages list, kept), context references (the 2.5 context build result sources, shown when built). The panel keeps today's honest behavior: sending shows a note, no fake AI reply. Real run wiring is 3.1.5.
6. **Bottom panel (`components/ide/activity/bottom-panel.tsx`).** Tabs: Agent logs (latest agent run + events from `GET /projects/:id/agent-runs`-adjacent data already loaded; empty state when none), Background jobs (`GET /jobs`, diagnostic only, labeled), Activity history (`GET /projects/:id/events`, latest 20), Diagnostics (API health from `/health/ready`). Collapsible, closed by default. Errors show plain text.
7. **Status bar (`components/ide/status/status-bar.tsx`).** API status, project name, pending approvals count, latest agent run state. Clicking an item opens the matching bottom tab.
8. **Shell frame (`components/ide/shell/ide-shell.tsx`).** Owns the grid: top bar / left / center / right / bottom / status. `workspace-shell.tsx` becomes a thin wrapper that keeps today's panels inside the Overview tab (behavior unchanged) and renders the new frame around it. Panels move out in later subphases.
9. **UX rules.** Desktop-first. Dark and light themes via the existing `.dark` tokens and `ThemeToggle`. Keyboard: all controls are real buttons/selects, focus visible, Esc closes menus. Responsive: below `lg` the left sidebar collapses to a toggle row, the right panel hides behind its toggle. Loading skeletons: pulse blocks while hooks load. Error boundaries: one boundary per region (top bar, sidebar, center, right, bottom) so one failure does not blank the shell. Clear empty states everywhere.

## Boundaries

- No new backend endpoint. No new library. No schema change.
- Explorer tree content (3.1.3), artifact editing (3.1.4), real AI runs (3.1.5), palette dialog (3.1.6), workspace search (3.1.7), resize handles (3.1.8), session persistence (3.1.9) stay out.
- The command palette button and search slot are visible but inert in 3.1.2. They must not pretend to work.
- Favorites: no backend field exists. The slot shows the honest empty state only.

## Files

- New: `components/ide/shell/{ide-shell,top-bar,left-sidebar}.tsx`, `components/ide/editor/{editor-area,tab-bar}.tsx`, `components/ide/assistant/assistant-panel.tsx`, `components/ide/activity/bottom-panel.tsx`, `components/ide/status/status-bar.tsx`, `components/ide/shell/error-boundary.tsx`.
- Changed: `app/layout.tsx` (viewport-height shell, header only outside IDE), `components/ide/workspace-shell.tsx` (thin wrapper, panels unchanged), `features/ide/state/ide-context.tsx` (tabs, split flag, bottom panel state), `features/ide/types/ide.ts` (`IdeTab` ids, `BottomTab`), `app/globals.css` (skeleton pulse is Tailwind's `animate-pulse`; focus ring utility if needed).
- Hooks: `useWorkspaces` new in `features/ide/hooks/` (list + switch). Bottom panel reads existing jobs/events/health endpoints through `lib/api/` wrappers.

## Acceptance

- `/workspace/:id/projects/:projectId` fills the viewport. No page scroll, no overflow, no overlap at desktop width.
- Top bar workspace/project selectors switch routes. Breadcrumbs update. Profile menu signs out.
- Left section buttons open center tabs. Recent artifacts open read-only tabs.
- Right panel mode selector works. Bottom panel tabs load real data or honest empty states.
- Small screen: sidebar and right panel collapse without breaking the center.
- E2E extended: shell regions visible, project switch works, sign out works. Screenshots reviewed.
- Gates pass. Tracker row added.
