# 21 — Collaboration surfaces (left sidebar stack)

_Source: `components/ide/collaboration/*` (13 files) · mounted in `shell/left-sidebar.tsx` under TeamPanel + CollaborationPanel_

## Purpose

Everything social in the IDE: presence, threaded comments with
mentions, structured review requests + inbox, sharing/guest access,
notifications, activity, team dashboard, preferences, and teams —
resolved per **target** (active artifact, or entity resolved via
`resolve-target`: Requirements / Decisions / Tasks / Projects /
Analytics analyses & dashboards).

## Components (`components/ide/collaboration/`)

| File                         | Surface                                       | Notes                                                                                                          |
| ---------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `collaboration-panel.tsx`    | Shell (`aria-label="Artifact collaboration"`) | Slot composition + Focus Mode toggle                                                                           |
| `collaboration-comments.tsx` | Comments slot                                 | Composer ("New comment"), threads, replies, resolve, @mention suggestions                                      |
| `review-panel.tsx`           | Reviews slot                                  | Create (Review title + reviewer picker), submit/start/approve/request-changes/reject/cancel, stale chips       |
| `review-inbox-panel.tsx`     | Review inbox slot                             | Reviews awaiting you, unified across targets                                                                   |
| `share-panel.tsx`            | Share slot                                    | Create/revoke links (token shown once), guest grants                                                           |
| `activity-panel.tsx`         | Activity slot                                 | Per-target audit-derived feed                                                                                  |
| `dashboard-panel.tsx`        | Dashboard slot                                | Widgets: my tasks, pending reviews, blockers, deadlines, recent changes, agent activity                        |
| `assistant-panel.tsx`        | Assistant slot                                | Deterministic presets (summarize discussion, pending approvals, handoff…) — never invents decisions            |
| `team-context-panel.tsx`     | Team context slot                             | Owner, pending decisions, active tasks for the project                                                         |
| `notification-inbox.tsx`     | Notifications slot                            | Bell list, unread count, mark read                                                                             |
| `preferences-panel.tsx`      | Preferences slot                              | Presence visibility, quiet hours (start/end), muted kinds, default reviewers/due days, saved dashboard filters |
| `team-panel.tsx`             | Teams (`data-testid="team-panel"`)            | Create team, invite by email with role picker ("Invitation role"), member list                                 |

Presence slot (in shell): live peers in the current room
(`presence-peer` rows); your visibility toggle lives in Preferences.

## Interactions & data

- Client: `lib/api/collaboration.ts` (comments, reviews, shares,
  guests, notifications, preferences, dashboards, assistant, agent
  workflows, presence — also powers the public share page, doc 24).
- Realtime: comments/reviews broadcast to artifact rooms or the
  workspace room (entity targets); membership removal force-
  disconnects sockets (outsiders then 404 everywhere).
- Mentions: `@userId` tokens → Mention rows + notifications
  (members only).

## States

- No target (empty editor): stack shows guidance. Review stale-base
  markers when the target changed since the request. Guest accounts
  see only granted resources.

## Redesign direction

- Today this is a long slot stack in the sidebar — the redesign
  should make it a proper docked "Collaboration" panel with tabs
  (Comments · Reviews · Activity · Share) and keep Focus Mode as the
  one-click declutter. Notification/review counts should badge the
  TopBar and FEATURES entries consistently.

## As built — tabbed dock wave (2026-12-31)

- The 12-slot stack is now the prototype tabbed dock (`CollaborationPanel` card + presence header + `role="tablist"` **Comments · Reviews · Activity · Share · Team**, Reviews pending-count badge). Tab map: Comments = Discussion; Reviews = Reviews + Review inbox; Activity = Team dashboard + Recent activity; Share = Share; Team = Team context + Team assistant + Notifications + Collaboration preferences. **All slots stay mounted** (inactive panels hidden) so sockets/fetches/optimistic saves are unchanged; every slot `data-testid` and `pref-*` contract preserved.
- Focus Mode collapses the dock to Comments (tablist hidden) and restores the previously active tab on exit; Alt+C/Alt+R switch to the owning tab before focusing the composer. Interiors tokenized dir-wide (muted/border vars → semantic tokens ×41, danger/amber → error/warning, token rows/cards; presence peers gained initials avatar chips).
- Specs updated scopedly for tab activation only: `collab-reviews`, `collab-prefs`, `collab-inbox`, `collab-sharing`, `collab-assistant`, `collab-journey-315` (team/share/review steps). All collab specs green **except `collab-journey-315`**, which fails intermittently-to-deterministically in this environment at realtime co-edit convergence (step 4a and the step-13 `LeadAfterDrop`-after-reconnect marker; 6 attempts, failure point wanders; minimal two-page repro and `collab-doc`/`collab-canvas` pass, and the sync code is untouched by this wave — recorded as a pre-existing environment/timing issue, with the spec's convergence waits lengthened and an autosave-acknowledgement poll added at step 13).
- Screenshots `wave5-collab-{light,dark}.png` (Share tab active).
