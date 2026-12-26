# 183 — Stage 3.15 Wave B: Realtime, Presence, Collaborative Docs/Canvas, Structured OCC (3.15.6–3.15.10)

Follows doc 182 (Wave A). Migrations:
`20261225160000_collaboration_doc_updates` (`collab_doc_updates`).
Deps added: `ws`, `yjs`, `y-protocols` (api); `yjs`, `y-protocols`,
`y-prosemirror` (web). Shared/API/web builds green; API suite solo vs
`test.db` (`main.subphase-3.15.test.ts`); E2E two-context journeys green
(msedge, serial): `collab-doc.spec.ts`, `collab-canvas.spec.ts`.

## 3.15.6 Realtime Foundation

`apps/api/src/collaboration/realtime.service.ts`: raw `ws` server
(`noServer`, attached to the HTTP server upgrade at `/api/v1/collab/ws`,
`maxPayload` 512 KB). Auth via Better Auth session cookie on upgrade
(401 otherwise). Rooms `workspace:<id>` / `artifact:<id>` authorized on
join (artifact → project → workspace). Heartbeat ping/pong (30 s),
per-socket rate limit (200 msgs/10 s), `disconnectUser` (used by team
removal, 3.15.2), `broadcastToRoom`, stats endpoint
(`GET /collaboration/realtime/stats`). In-process rooms only — no Redis;
single-instance assumption documented in code.

## 3.15.7 Presence & Awareness

Server-side ephemeral presence map (room → user → stamped state, 45 s
TTL sweep in the heartbeat loop; client heartbeats every 5 s). The
server stamps `userId` on presence payloads (spoof-proof); join-time
snapshot lists current peers; `presence-left` broadcast on disconnect/
timeout. Yjs Awareness relays peer-to-peer over the same gateway.
`usePresence` hook + `CollaborationPanel` peers list
(`presence-peers`/`presence-peer`). Presence is never persisted.

## 3.15.8 Collaborative Document Editing

Custom Yjs provider over our gateway (`lib/realtime/yjs-room-provider.ts`):
step1/step2 sync, local update streaming, awareness relay; server keeps
a per-room `Y.Doc`, replies to step1 with diff state, applies + persists
every update as a `collab_doc_updates` row (room-keyed), and pushes full
state on join. Tiptap v3 + `ySyncPlugin`/`yCursorPlugin`/`yUndoPlugin`
(`document-collab.ts`; StarterKit in v3 has no History — Yjs UndoManager
is the undo story). Hydration guard: when the synced fragment is
non-empty, the first REST snapshot `setContent` is skipped (it would
clobber newer CRDT content with the possibly-stale saved JSON) — this
race was the main 3.15.8 bug, found via wire logging against `dev.db`
(E2E) vs `test.db` (vitest) confusion. Client outbox queues sends made
while CONNECTING. Proof: two browser contexts type concurrently, each
sees the other's text without reload; late joiner replays from DB.
Offline recovery = CRDT convergence on reconnect (step1/step2).
Snapshots: existing document autosave/revisions unchanged.

## 3.15.9 Collaborative Canvas Editing

`lib/realtime/canvas-collab.ts`: per-element Y.Maps (elements,
connections) + z-order index map + background meta; publish diffs per
element from `CanvasStudio.applyChange`; remote applies rebuild the
`CanvasDocument` and mark dirty so the existing autosave persists a
revision snapshot. Selection awareness (`canvasSelection`) renders
peers' selected elements with an amber ring (`data-peer-selected`),
independent of own selection. Two bugs found+fixed here: (1) React
functional-updater capture ran too late to publish — `applyChange` now
computes synchronously from `docRef`; (2) peer ring was suppressed when
the element was also locally selected. Regressions run:
`canvas-freeform.spec.ts` (see doc 184 note on its draw-commit fix) and
`collab-canvas.spec.ts` green. Server side needed no changes (room-keyed
persistence from 3.15.8 is generic). Structured (React Flow) view gets
remote state via the same `document` prop; peer rings render in
freeform only.

## 3.15.10 Structured Artifact Collaboration (OCC)

`Task` and `ProductEntity` already carried `version` columns; this wave
upgrades their plain 409s to field-level optimistic concurrency:

- Shared: optional `base` (client-read field values) added to
  `updateTaskRequestSchema` / `updateEntitySchema` (additive).
- API helper `collaboration/structured-concurrency.ts`: per-field
  analysis — already-applied → merged; `base == current` → mergeable;
  otherwise conflict. Consequential fields (task `status`; entity
  `status` + `payload`) NEVER merge on mismatch (no LWW). 409 body is
  the shared `VersionConflictBody` in `error.details` (exception filter
  now propagates `details` from `HttpException` responses).
- Tasks: atomic `updateMany(where id+version)` replaces check-then-write
  (closes the load/write race); disjoint merges apply only applicable
  fields inside the same transaction (estimate/assignment side effects
  gated likewise); activity records `mergedFields`.
- Entities: repo was already atomic (`updateEntityVersioned`); on
  mismatch the service re-reads, analyzes, merges applicable fields
  (title), and records changes against the fresh row.
- Tests: unit analyzer suite (6 its) + API journeys for disjoint merge,
  same-field conflict, status/payload no-LWW. Web change-preview UI is
  deferred (structured details are available to clients via
  `error.details`); editors keep strict-retry behavior until they send
  `base`.

Next: Wave C — comments + mentions (doc 184).
