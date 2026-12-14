# Subphase 2.1: Workspace and Project Domain

User text received Dec 14, 2026. Goal: ownership and isolation boundary for all future features.

## Scope as sent

- 2.1.1 Workspace: create, rename, update settings, archive, list accessible, ownership, membership, workspace-level config.
- 2.1.2 Project: create, update, archive, restore, metadata, lifecycle states DRAFT/ACTIVE/PAUSED/ARCHIVED, membership rules, ownership.
- 2.1.3 Authorization: centralized deny-by-default for workspace access, project access, artifact create/modify, member management, admin ops.
- 2.1.4 Endpoints: POST/GET /workspaces, GET/PATCH /workspaces/:id, POST/GET /workspaces/:id/projects, GET/PATCH /projects/:id, POST /projects/:id/archive, POST /projects/:id/restore. All enforce workspace authorization.
- 2.1.5 Integration: connect APIs to workspace UI. Test create, membership, cross-workspace denial, archive/restore, concurrent updates.

## Build decisions (this repo)

- SQLite stays (Phase 1.5 user decision). No Postgres switch in 2.1.
- Workspace gains: archivedAt, settingsJson (JSON text, SQLite has no Json type).
- Project gains: status (DRAFT default), ownerId, archivedAt, updated via optimistic concurrency: every PATCH must send expectedUpdatedAt; mismatch returns 409.
- New `AuthorizationService` in API: one deny-by-default policy function. Roles: owner > admin > member > viewer.
  - read workspace/project: any member.
  - create project, update project: owner/admin/member. Viewer denied.
  - rename workspace, settings, archive workspace: owner/admin only.
  - member management (list/add/change/remove): owner/admin only. Owner cannot be removed or demoted. Last owner cannot leave.
  - artifact create/modify: same rule as project update (member+). Enforced now as a shared check future artifact code must call.
- Archive is soft: archived projects hidden from default list; restore only from ARCHIVED. Archived workspace rejects new projects and updates with 409.
- Workspace list excludes archived by default; `?includeArchived=true` shows them.
- Member endpoints added beyond the sent list because authorization needs a management surface: GET/POST /workspaces/:id/members, PATCH/DELETE /workspaces/:id/members/:userId. Invite is by existing user email only (no mail in Stage 2.1).
- UI: workspace page lists real workspaces from API, create + rename + archive forms; shell shows real project list with create, status change, archive/restore. Mock data removed.
- Audit: workspace/project create/update/archive/membership changes write AuditEvent rows.

## Acceptance gate

Authorized user creates and manages projects. Unauthorized and cross-workspace access denied (404 hides existence; wrong role gets 403). Concurrent update with stale timestamp gets 409.
