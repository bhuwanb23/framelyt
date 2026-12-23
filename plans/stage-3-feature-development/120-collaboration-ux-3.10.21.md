# 120 — Collaboration UX (Stage 3.10.21)

Status: **Complete** (API + UI + tests). Builds on 3.10.20 notifications: mention fan-out reuses `TasksService.notifyUsers`.

## What shipped

### Schema (migration `20261223120000_stage31021_collaboration`)

- `TaskComment.parentId` (self-relation `CommentReplies`) — threaded comments.
- `TaskAttachment` (taskId, fileName, mimeType, sizeBytes, storageKey, uploadedById) — metadata registry; `storageKey` = `local/<taskId>/<uuid>/<safeName>` dev path. Bytes live in object storage in prod (Render filesystem is ephemeral); v1 registers metadata only.
- `SavedTaskFilter` (projectId, workspaceId, userId, name, filterJson) — per-user saved views.

### Shared contracts (`packages/shared/src/tasks.ts`)

- `taskCommentDtoSchema` gains `parentId: string | null`; `createTaskCommentRequestSchema { body, parentId? }`.
- `parseMentions(text)` — `/@([A-Za-z0-9_-]{6,})/g`, deduped in order (user ids are ≥6 chars; short tokens ignored).
- `buildThreads(comments)` — roots (no parent or orphan) with flattened replies sorted by `createdAt`.
- `MAX_ATTACHMENT_SIZE_BYTES = 10 MB`; attachment DTO/create schemas.
- `bulkEditRequestSchema` — `taskIds` 1–100 + patch {status?, priority?, assigneeId?, title?}, ≥1 patch field required.
- Saved-filter DTO/create schemas; `TASK_BRIEF_MARKER` + `taskBriefSchema { taskId, taskKey, summary, bullets }`.

### API (`TasksService` + controller)

- `POST tasks/:id/comments` — validates parent exists on same task (else 400); `@mention` ids ∩ workspace members → `comment.mentioned` notifications via 3.10.20 fan-out (actor excluded, preferences honored).
- `GET/POST tasks/:id/attachments`, `DELETE tasks/:id/attachments/:attachmentId` — member+ write, viewer read.
- `POST projects/:projectId/tasks/bulk-edit` — dedupe ids; 400 listing missing ids; **all** status transitions pre-validated (`ensureWorkflow` + `checkTransitionGate`) before anything applies (atomic); applies via normal transition/update paths; audit `task.bulk_edited`; returns `{ updated, taskIds }`.
- `GET/POST projects/:projectId/tasks/filters`, `DELETE .../filters/:filterId` — own filters only (delete of another user's → 404).
- `POST tasks/:id/brief` — deterministic AI brief via `generateStructured` (`TASK_BRIEF_MARKER` fake branch parses `key=/status=/priority=/links=/comments=`), deterministic fallback summary.

### UI (execution-studio)

- Threaded comments with indented replies, Reply buttons, reply banner, mention picker (`@<userId>` insert).
- Context panel (parent epic/sprint + link count), AI Task Brief panel (generate + render), attachment chips (add/delete).
- Bulk-edit panel (comma-separated keys → ids resolved client-side, priority/status apply, result line), saved-filter chips + search/status filters.
- Focus Mode toggle (hides progress/risks/living/notifications/agent panels).
- Task Diff view: activity rows render `before → after` changed keys.

## Tests

- Unit (`tasks-contracts.test.ts`, 39 tests): `parseMentions` (dedupe/order/short-token), `buildThreads` (nesting, deep flatten, orphan→root, empty).
- API `Subphase 3.10.21`: reply nesting persists parentId; bogus + cross-task parents → 400; mention creates `comment.mentioned` for the member only; bulk edit applies to all, bad id → 400 with nothing applied, viewer → 403; attachment lifecycle + viewer upload 403; saved filters owner-private (other's delete → 404); brief summary contains task key; outsider → 404.

## Out of scope (unchanged)

Live push delivery, real file-byte upload/object storage, comment reactions/editing.
