# 182 — Stage 3.15 Wave A: Teams, Permissions, Invitations, UI (3.15.2–3.15.5)

Follows doc 181 (3.15.1 architecture). Migration:
`20261225143000_collaboration_teams_invitations` (teams, team_memberships,
invitations). Shared + API + web builds green; API tests solo vs `test.db`
(`main.subphase-3.15.test.ts` 3 its + `permissions.unit.test.ts` 7 its);
E2E `collaboration.spec.ts` green (msedge, serial).

## 3.15.2 Team & Membership Management

`apps/api/src/collaboration/teams.service.ts` (+controller, routes nested
under `/workspaces/:workspaceId/teams`): create (creator becomes team owner
in the same transaction), rename/archive, member add (target must already be
a workspace member), role/status updates, soft removal (`REMOVED` excludes
from active access immediately), ownership transfer (target becomes owner,
actor drops to admin), last-owner guard, team activity from `AuditEvent`.
Outsiders get 404 at the workspace boundary (existence hidden).

## 3.15.3 Roles, Permissions & Access Policies

`PERMISSION_CATALOG` in shared (owner/admin full; editor create/edit/review/
agent.execute; reviewer read+review; viewer read-only; guest artifact.read
only — deny-by-default). `AuthorizationService` extended (backward-compatible
with `roleRank`): `effectiveCollaborationRole` (workspace-mapped role raised
by ACTIVE team membership), `hasPermission`, `assertPermission` (404
outsider / 403 lacking), `assertProjectPermission`. Team invite/remove now
gate on `member.invite`/`member.remove`. Permission _changes_ are audited by
the mutating services (`team.member_*`, `invitation.*`).

## 3.15.4 Invitations & Onboarding

`invitations.service.ts`: 256-bit tokens stored as SHA-256 hashes, 7-day
expiry, single-use; create (409 on duplicate pending), list (lazy expiry),
resend (rotates token + expiry), revoke, preview (sanitized, non-consuming),
accept (email must match signed-in user; creates/updates workspace
`Membership` — editor/reviewer→member, viewer/guest→viewer — and
`TeamMembership` when invited to a team), decline. Per-actor create rate
limit (20/hour, in-service; global IP limiter also applies). Plaintext token
returned once on create/resend for link sharing; email delivery deferred to
3.16 integrations (documented in code).

## 3.15.5 Collaboration Workspace UI

`lib/api/collaboration.ts` client; `TeamPanel` in the IDE left sidebar
(teams list/create, members with role selects + remove, add-workspace-member,
invite-by-email with one-time token output, pending invitation resend/revoke);
`CollaborationPanel` shell with presence/comments/activity slots filled by
Waves B–C. E2E journey: signup → workspace/project → create team in sidebar →
invite → token shown → API list shows PENDING without token.

Next: Wave B realtime (3.15.6–3.15.10).
