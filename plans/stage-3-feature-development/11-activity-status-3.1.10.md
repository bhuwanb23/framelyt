# Subphase 3.1.10 — Activity and Status Center

Status: **Done. Validated Dec 15, 2026.**
Date: Dec 15, 2026. Prerequisite: 3.1.9 done.

## 1. Goal (from user)

Make background operations visible and understandable: agent run status, background job progress, recent artifact changes, pending approvals, error notifications, retry actions, connection status, system health indicators. States: IDLE, RUNNING, WAITING_FOR_APPROVAL, COMPLETED, FAILED, CANCELLED. Connects to Agent Runtime, Background Worker, Event System, Workflow Engine.

Acceptance: "A user can start an agent operation, monitor its progress, inspect a failure, and navigate to its result."

## 2. What exists today (verified in code)

- Bottom panel (3.1.2) has 4 tabs: Agent logs, Background jobs, Activity history, Diagnostics. Data loads once when the panel opens. No polling.
- Agent logs read one run from `useKnowledge` (Overview panel, this page load only). Runs from the AI panel (3.1.5) and past sessions do not show.
- Jobs tab reads `job.name`, but the job record has `type`, not `name`. Every row shows "job". Only diagnostic jobs exist (ping/fail), in-process or Redis queue.
- Diagnostics tab shows `/health/ready` status only. `/health/diagnostics` (database, redis, queue mode) is unused by the web UI.
- Status bar: API ok/unreachable once at mount, pending approvals count (loads once), agent state from the Overview hook. Clicking approvals opens Activity history, which shows no approvals.
- No list-runs endpoint exists (`GET /agent-runs/:id` only). No retry surface except inside the AI panel.
- Approvals, events (`/projects/:id/events`), artifacts, jobs (`GET /jobs`), health endpoints all exist and are permission-checked.

## 3. Lock for 3.1.10 (smallest honest build)

### Backend — one endpoint

- `GET /projects/:id/agent-runs?limit=N` → newest-first run summaries (same DTO without `events`). Member+; outsider 404 via the existing project access check. Limit clamps 1–50, default 20. No new tables, no new engine.

### Frontend — one activity hook, one status bar, same bottom panel

- `useActivity` gains: run summaries, full diagnostics, gentle polling while the bottom panel is open (4 s, guarded against overlap, cleared on close/unmount), one Refresh button, per-source errors kept visible with last good data.
- Agent logs tab → run list (newest first): plain state label (Idle when none, Running for CREATED/QUEUED/RUNNING, Waiting for approval, Completed, Failed, Cancelled), mode, prompt, time, tool count. Click a run → detail loads (`GET /agent-runs/:id`): event lines, failure text when FAILED. Buttons: Cancel (active runs, existing endpoint), Retry (FAILED/CANCELLED: rebuild the same steps from the run's TOOL_CALL events and start a new run; label says a new run starts), Open AI panel.
- Background jobs tab → real `type`, status, attempts, times, error text. "Start diagnostic ping" button submits one harmless ping job so progress is visible end to end. Retry on a failed job resubmits the same type and payload as a new job, labeled as such. No fake progress bars: jobs are near-instant in-process; rows show true status text.
- Activity history tab → pending approvals block first (target title, state, Review button opens the Overview tab where approvals are decided), then recent artifact changes (latest 8 by `updatedAt` from the artifacts list, Open button opens the real tab), then project events as today.
- Diagnostics tab → system health indicators from `/health/diagnostics`: API, Database, Queue (Redis or in-process fallback, said in plain words), checked time. Plus connection failure state: when the API is unreachable the status bar and diagnostics say so in plain text.
- Status bar → polls every 10 s while the page is open: API state from diagnostics (ok/degraded/unreachable), latest agent run state from the new list endpoint, pending approvals count (reloads on the same tick), jobs count. Each item still opens its bottom tab; approvals now opens Activity history where the pending list actually is.
- Palette: "Open activity center" command (View) opens the bottom panel logs tab.
- The AI panel keeps its own run state (3.1.5). The status center reads the same server runs and converges by polling; no state lift, no duplicate source of truth.

### Boundaries

- No new tables, queues, or push channel. Polling only, page-open only.
- Job progress percent is not invented. Diagnostic jobs finish in milliseconds in-process; the UI shows status text, not a fake bar.
- Retry starts a new run/job. It never rewrites history and never claims the old record changed.
- Approval decisions stay in the Overview approvals panel (2.11/3.1.5 surface). The center links there; it does not add a second decision UI.
- No server notifications store. Error text comes from live endpoints plus the last load error.

## 4. Manual check (acceptance path)

1. AI panel: send an Ask message → bottom logs (Ctrl+J) shows the run move to Completed; status bar Agent reads COMPLETED.
2. API-made failed run (write tool in Ask mode) appears as Failed; expand shows the error; Retry starts a new run row.
3. Jobs tab: Start diagnostic ping → row `diagnostic.ping` reaches completed.
4. Diagnostics shows API ok, Database ok, queue mode in plain words.
5. Activity shows recent artifact change with Open; pending approvals block links to Overview.

## 5. Tests and gates

- API test: member lists project runs (summary has no `events`), outsider 404, viewer 403, limit clamps.
- E2E: new status-center test — Ask run via panel → logs tab shows COMPLETED row → expand shows events; API-failed run → Retry adds a new run; jobs ping button → completed row; diagnostics shows ok values.
- Gates: format, build, typecheck, lint, API tests, E2E, secret scan. Update this file, tracker, architecture doc. No commit unless user asks.
