# API Reference — Stage 2

Base: `/api/v1`. Interactive docs: Swagger UI at `/api/docs` (started API only). Auth: session cookie from Better Auth (`/api/v1/auth/*`). Errors: `{error:{code,message,category,details?},requestId?,path,timestamp}`. Rules: outsider 404, wrong role 403, stale version 409, bad body 400.

## Health and AI (Stage 1)

- `GET /health/live`, `GET /health/ready` (process + database), `GET /health/diagnostics` (no secret values)
- `GET /ai/models`, `POST /ai/generate` (session required; test provider unless a real key is configured)

## Workspace domain (2.1)

- `GET/POST /workspaces`, `GET/PATCH /workspaces/:id`, `POST /workspaces/:id/archive`
- `GET/POST /workspaces/:id/members`, `PATCH/DELETE /workspaces/:id/members/:userId`
- `GET /workspaces/:workspaceId/audit?entityId=&limit=` (final check; member only, newest first)
- `GET/POST /workspaces/:workspaceId/projects`, `GET/PATCH /projects/:id`, `POST /projects/:id/archive|restore`

## Product Brain (2.2)

- `POST/GET /projects/:projectId/entities` (?type= filter)
- `GET/PATCH /entities/:id`, `POST /entities/:id/archive|restore`
- `GET/POST /entities/:id/sources`, `PATCH /entities/:id/sources/:sourceRefId`

## Artifacts (2.3)

- `POST/GET /projects/:id/artifacts`, `GET/PATCH /artifacts/:id`
- `GET /artifacts/:id/versions`, `GET /artifacts/:id/versions/:version`, `POST /artifacts/:id/restore`

## Knowledge and context (2.4, 2.5)

- `POST /projects/:id/knowledge/ingest` (TEXT/ARTIFACT/ENTITY; duplicates skipped)
- `POST /projects/:id/search` (keyword only; semantic/hybrid return 400 until an embedding provider exists)
- `POST /projects/:id/context` (builds prompt only; no model call)

## Agent, staged changes, approvals (2.6, 2.7, 2.11)

- `POST /projects/:id/agent-runs`, `GET /agent-runs/:id`, `GET /agent-runs/:id/events`, `POST /agent-runs/:id/cancel`
- `GET /projects/:id/staged-changes`, `GET /staged-changes/:id`, `POST /staged-changes/:id/approve|reject` (legacy path, delegates to approvals)
- `POST/GET /projects/:id/approvals`, `GET /approvals/:id`
- `POST /approvals/:id/submit|approve|apply|reject|request-revision|cancel`

## Events, relationships, changes (2.8, 2.9, 2.10)

- `GET /projects/:id/events`, `GET /events/failed?workspaceId=`, `GET /events/diagnostics?workspaceId=`, `POST /events/dispatch`
- `POST /entities/:id/relationships`, `DELETE /relationships/:id`, `GET /entities/:id/relationships/incoming|outgoing`, `GET /entities/:id/dependencies|dependents|trace`
- `GET /projects/:id/changes`, `GET /entities/:id/changes`, `GET /artifacts/:id/changes`, `GET /artifacts/:id/diff?from=&to=`, `POST /entities/:id/impact`

## Jobs (Stage 1 diagnostic)

- `POST /jobs/diagnostic`, `POST /jobs/diagnostic-fail`, `GET /jobs`, `GET /jobs/:id`
