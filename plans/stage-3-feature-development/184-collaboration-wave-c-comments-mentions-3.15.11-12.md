# 184 — Stage 3.15 Wave C: Comments, Mentions & Final Gate (3.15.11–3.15.12)

Follows doc 183 (Wave B). Migrations:
`20261225190000_collaboration_comments`, `20261225193000_mentions`
(both deployed to `test.db` and `dev.db`). Builds green (shared/api/web);
E2E two-context journeys green (msedge, serial): `collab-comments.spec.ts`,
`collab-mentions.spec.ts`.

## 3.15.11 Comments & Discussions

Unified `CollaborationComment` model (polymorphic
targetType/targetId, `anchorId` for document block / canvas element,
`parentId` threading, `resolvedAt`, soft edit (`editedAt`) / delete
(`deletedAt`), `sourceRefsJson`). `workspaceId`/`projectId` are
denormalized at creation from the resolved target (artifact family →
Artifact, REQUIREMENT/DECISION/ROADMAP_ITEM → ProductEntity, TASK,
PROJECT), so listings survive target deletion: rows return
`targetMissing: true` instead of erroring. Per-domain comment APIs are
untouched.

API (`/workspaces/:workspaceId/comments`): create (reply parent must
belong to same target), list, PATCH (body edit = author only;
resolve/reopen = author or editor+), DELETE soft (author or workspace
admin; body masked in DTOs). Viewer/guest roles cannot create (403);
outsiders 404. Creates/resolves broadcast `comment.created` /
`comment.resolved` events to the artifact room for live panel updates.

UI: `CollaborationComments` in the panel Discussion slot (artifact tabs
only) — threaded roots/replies, composer, inline reply, resolve/reopen,
delete (author), anchor jump (scroll+focus `[data-element-id]` /
block id), deleted-target banner. Attachments deferred (no upload path
yet — documented limitation).

## 3.15.12 Mentions & Assignments

Format reuses the tasks convention: `@userId` tokens parsed by the
shared `parseMentions`. `processMentions` (collaboration/mentions.service.ts)
filters to workspace members only (outsider ids silently dropped — no
existence leak), writes `Mention` rows, and sends `Notification`s
(kind `comment.mentioned`). Wired into collaboration comment creation
and task create/update bodies (best-effort fan-out; stored content
never fails on mention errors).

- Suggestions: `GET /workspaces/:workspaceId/mentions/suggestions?q=`
  returns workspace members matching name/email (max 8) — requester
  must be a member (outsiders 404; non-members never exposed).
- History: `GET .../mentions` (+`?unreadOnly=true`), `PATCH .../:id/read`.
- UI: `@` trigger dropdown in the root composer inserts `@userId`;
  posted bodies render tokens as `@Name` (`data-mention-id`) using the
  workspace member map.
- Tests: API journey (suggestion scoping, member-only Mention +
  Notification, history/read cycle, task-body mention) + two-context
  E2E (dropdown → insert → rendered mention for the member).
  Assignment links beyond task assignee notifications are unchanged
  (existing `task.assigned` flow).

## Final gate (3.15.1–3.15.12)

- Builds: shared/api/web all green (dist rebuilt before E2E).
- Units: API collaboration units 13/13 (permissions 7 + structured
  concurrency 6); shared 74/74.
- API suite vs `test.db`, solo per split file (deterministic path;
  full-parallel runs are contention-flaky on this machine):
  all 13 `main.*` files green + domain suites 309 passed/1 skipped
  → **434 passed, 1 skipped of 435 its** = 412 sweep baseline + 23 new
  (10 API its in `main.subphase-3.15.test.ts` + 13 unit its), plus the
  1 pre-existing skipped benchmark.
- E2E cold batch (ports killed first, msedge, serial):
  `collaboration`, `collab-doc`, `collab-canvas`, `collab-comments`,
  `collab-mentions` — **5/5 passed**. Regressions this session:
  `document-editor.spec.ts`, `canvas-freeform.spec.ts` green.
- Endpoint smoke (`sweep-endpoint-smoke.mjs` vs dist-booted API):
  exit 0, no FAIL lines (47 PASS lines).
- Canvas-freeform spec fix (honest note): the draw-commit step was
  fragile twice over — an app-side robustness fix (window-level
  `pointerup` draw commit fallback in `FreeformCanvas`; the SVG-only
  handler missed releases not retargeted to the SVG) plus a spec-side
  hit-probing click helper (overlay zoom/minimap controls could cover
  an element center depending on fitted viewport).

## Known limitations (documented, deferred)

- Realtime is single-instance in-process (no Redis): rooms/presence do
  not cross processes. Horizontal scaling needs a Redis adapter behind
  `RealtimeService` (interface already isolated).
- Comment attachments: no upload path; `sourceRefs` stored only.
- Structured-edit change-preview UI: API returns full conflict DTOs;
  editor UIs do not yet render previews or send `base` (strict retry).
- Collaborative canvas peer rings render in freeform view only;
  structured view syncs content without selection rings.
- Invitation email delivery (3.16): tokens returned once via API/UI.
- No commit made (standing instruction).
