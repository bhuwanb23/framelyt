# 181 — Stage 3.15.1: Collaboration Architecture

Spec: `docs/plans/stage_3.15.md` §5. Scope of this stage slice: 3.15.1–3.15.12
(Waves A–C). Decisions confirmed with user: additive `Team`/`TeamMembership`
inside a workspace; Nest `ws` gateway + Yjs CRDT.

## 3.15.1.1 Audit of existing services (Serena-verified)

- **AuthN**: Better Auth (`User`/`Session`/`Account`/`Verification`); session
  cookie is the realtime upgrade credential.
- **Workspace membership**: `Membership` (unique user+workspace; role string
  owner/admin/member/viewer) + `WorkspacesService`
  (`addMember/updateMember/removeMember/listMembers`) + `AuthorizationService`
  (`roleRank` 4/3/2/1, `assertWorkspaceAccess`, `assertProjectAccess`,
  `assertArtifactWrite`, `assertEntityAccess`).
- **Authorization**: role-rank based only; no permission catalog, no
  project-level membership model (project access derives from workspace role).
  → 3.15.3 extends `AuthorizationService` with a deny-by-default permission
  catalog, backward-compatible with `roleRank`.
- **Events/activity**: `OutboxEvent`, `ConsumedEvent`, `ChangeRecord`,
  `AuditEvent` + per-domain activity (`TaskActivity`, `recordActivity`).
  → collaboration events ride the existing outbox/audit; presence is
  ephemeral and never persisted as history.
- **Notifications**: `Notification` + `NotificationPreference` exist
  (tasks domain). → 3.15.12 reuses them with collaboration kinds.
- **Artifact engine**: `Artifact`/`ArtifactRevision` (ProseMirror-compatible
  JSON for documents), `Document` 1:1 with artifact; canvas via React Flow.
  Per-domain comments already exist (`DocumentComment`, `CanvasComment`,
  `TaskComment`, `RequirementComment`, `RoadmapComment`, `IdeationComment`).
  → 3.15.11 adds a unified comment model; existing APIs untouched.
- **Realtime**: none. No WebSocket gateway, no Yjs/Tiptap deps, no Redis
  (BullMQ worker runs idle by design). → 3.15.6 builds an authenticated `ws`
  gateway with in-process rooms (single-instance assumption documented).

## 3.15.1.2 Boundaries

Collaboration Domain owns: teams, team membership, invitations, roles/
permissions catalog usage, presence, shared editing sessions, comments,
mentions, collaboration notifications, collaboration preferences.
Existing domain services keep owning canonical requirements, decisions,
tasks, roadmaps, approvals (CRDT never bypasses their business rules).

## 3.15.1.3–4 Contracts shipped

`packages/shared/src/collaboration.ts` (barrel-exported):

- `CollaborationServiceContract` (inviteMember, createComment, requestReview,
  getActivity, getPresence) with authenticated `ActorContext` on every op.
- Roles/permissions catalog (`PERMISSION_CATALOG`, `roleHasPermission`,
  legacy workspace-role mapping) — names prefixed `Collaboration*` to avoid
  collisions with `security.js` (`Permission`) and `ideation.js`
  (`CreateCommentInput`).
- Team/member/invitation DTOs+schemas; presence/session DTOs; realtime
  envelope (`join|leave|yjs-sync|yjs-awareness|presence|event|pong`, Yjs
  payloads base64 in `payload.yjs`); collaboration event kinds
  (`member.invited/joined/removed`, `comment.created/resolved`,
  `review.requested/completed`, `notification.created`,
  `collaboration.session.started/ended`); unified comment/mention DTOs;
  structured-concurrency DTOs (`expectedVersion`, `VERSION_CONFLICT` body
  with field-level conflicts + mergedFields).

Shared build green. Next: 3.15.2 (Team schema + APIs).
