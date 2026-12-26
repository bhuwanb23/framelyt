# 188 — Stage 3.15 Wave G (part 1): Sharing, Dashboards, Preferences, Cross-Studio (3.15.19–3.15.22)

Migration: `20261225213000_collaboration_sharing` (`share_links`,
`guest_accesses`, `access_logs`). Builds green (shared/api/web);
API its green for 3.15.19/20/21/22; E2E green: `collab-sharing`,
`collab-prefs`, `collab-cross-studio`.

## 3.15.19 Guest Access & External Sharing

Both models (user-confirmed):

- **Share links**: 256-bit tokens, SHA-256 hashed at rest, read-only,
  optional expiry, revocable. Plaintext returned once at creation.
  Public `GET /api/v1/share/:token` (no session) returns the shared
  resource (artifact latest revision content / entity / project) and
  writes an `AccessLog` (`LINK`) row. Invalid/expired/revoked → generic 404. Manager-gated create/list/revoke (viewer/reviewer/guest 403).
  Web: `SharePanel` (create/copy/revoke) + public `/share/[token]` page.
- **Guest accounts**: `POST /workspaces/:id/guests` grants a user a
  resource-scoped `GuestAccess` (READ|COMMENT, optional expiry) and
  ensures a base `guest` membership. Guest memberships have
  `roleRank 0` — no general workspace access; CommentsService admits
  guests only through the grant check (list needs READ+, create needs
  COMMENT+, scoped to the granted target; everything else 404/403).
  Revocation is immediate. Realtime rooms refuse guests entirely
  (REST-only guests: no presence leakage, no CRDT writes).

## 3.15.20 Team Dashboards & Workload Views

`GET /workspaces/:id/dashboards/summary`: My Tasks (open, due-ordered),
Pending Reviews (mine + team counts), Assigned Decisions (caller-owned
decisions), Active Projects, Blocked Work, Upcoming Deadlines (14d),
Recent Changes (activity projection), Agent Activity (7d runs by state).
Coordination-only: no productivity inference anywhere. Saved filters
persist in `CollaborationPreference.savedDashboardFilters`.
UI: `DashboardPanel` widget grid in the collaboration panel.

## 3.15.21 Collaboration Preferences & UX

- `PreferencesPanel`: presence visibility (honored server-side in the
  realtime presence path — verified by ws test), quiet hours
  (start/end UTC inputs), muted notification kinds. Optimistic saves
  (controlled inputs must not snap back during PATCH).
- Focus mode (toggle hides secondary slots), keyboard shortcuts
  (Alt+C comment composer, Alt+R review title), Team Context Panel
  (open threads + pending reviews), Review Inbox panel (pending-mine
  queue), `prefers-reduced-motion` CSS for collaboration surfaces.

## 3.15.22 Cross-Studio Integration

Panel targets generalized from artifacts-only to any tab:
`CollabTarget {targetType, targetId, room}`. Artifact tabs fast-path;
entity tabs resolve via `GET /workspaces/:id/comments/resolve-target`
(artifact→ARTIFACT, entity REQUIREMENT/DECISION mapped, task→TASK,
project→PROJECT; unmapped entity types → panel shows unavailable).
Comments/reviews/share/activity/team-context all consume the generic
target. Live updates: artifact room for artifacts, workspace room
(filtered by `payload.targetId`) for entity/task/project targets.
Reachability: panel is mounted in the IDE sidebar for every studio;
workspace-scoped slots (dashboard, inbox, assistant, review inbox,
preferences) work on section tabs too; artifact/entity-scoped slots
activate per tab kind. E2E proof on a Requirement entity tab.

## Known limitations

- Comment/review taxonomy covers artifacts, requirements, decisions,
  tasks, projects. Other entity types (FEATURE/GOAL/INSIGHT…) have no
  unified target yet (resolve-target 404 → "not available" panel state).
- Share links are READ-only by design; comment-only external access
  requires a guest account.
- Research tabs (`kind: "research"`) have no collab target; workspace
  slots still work there.
- Guest presence is excluded from realtime (REST-only by design).
