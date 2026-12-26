# 189 — Stage 3.15 Wave G (part 2): Security, Performance & Reliability Hardening (3.15.23)

No schema change. Builds green (api). API it `Subphase 3.15.23` green
(18/18 in `main.subphase-3.15.test.ts`); concurrent-editor benchmark run
against the built API on `dev.db` (results below).

## Gap found and fixed: membership removal now drops live realtime sessions

`WorkspacesService.removeMember` deleted the membership row but never
touched live websocket sessions — a removed member kept their open
socket (and room membership) until disconnect. The team-level removal
path already disconnected; the workspace-level path did not. Fixed:
`WorkspacesService` now optionally injects `RealtimeService`
(`@Optional() @Inject(...)`, `WorkspacesModule` imports
`CollaborationModule`) and calls `disconnectUser(targetUserId)` after
the delete, before the audit write.

## Hardening test coverage (`Subphase 3.15.23`, one it, sequential)

- **Outsider sweep**: a non-member cookie gets 404 from all seven
  workspace-scoped collaboration surfaces — reviews list, shares list,
  guests list, dashboards summary, assistant summarize, agent-runs
  list, activity feed. Unauthorized access count: 0 leaks.
- **Notification dedupe**: review submit → reviewer requests changes →
  owner resubmits the same version. The reviewer has exactly **1**
  `review.requested` notification for that review (`dedupeKey` suffix
  pins version), so resubmission has no duplicate effects.
- **REST/API perf**: median of 5 samples each for members list, reviews
  list, activity feed, dashboards summary, inbox — all assert < 1000 ms.
  The whole it (25 timed calls + dedupe flow + two websocket scenarios)
  completed in ~1.1 s on this machine, so the medians sit in the low
  tens of ms. Honest bound: these are controlled-local-network figures
  (sqlite, loopback), not production guarantees; the spec's p95 targets
  (300–500 ms) are met with wide margin locally.
- **Oversized websocket frame**: a 600 KB payload on the collab socket
  is rejected by the server's 512 KB `maxPayload` and the socket is
  closed by the server.
- **Revocation during session**: member joins the artifact room over
  ws; owner removes the member via REST; the member's socket is
  force-closed by the server (no manual close needed), and a REST
  reviews call immediately 404s. This proves the new disconnect wiring
  end-to-end.

## Concurrent-editor benchmark (built API, loopback, dev.db)

Script: `brag-output/work/s315dh-ws-bench.mjs` (temporary; removed at
final cleanup after numbers were recorded here). 100 users signed up
(auth rate limiter throttled the burst — 429 + backoff observed, which
is the limiter working as designed), all members of one workspace;
presence fan-out measured from user 0 to all others:

| Scenario                 | Clients | Connect (all) | Median receive | Max receive | Converged |
| ------------------------ | ------- | ------------- | -------------- | ----------- | --------- |
| Editors (artifact room)  | 5       | 40 ms         | 7 ms           | 7 ms        | 4/4       |
| Editors (artifact room)  | 10      | 76 ms         | 5 ms           | 6 ms        | 9/9       |
| Editors (artifact room)  | 25      | 187 ms        | 5 ms           | 6 ms        | 24/24     |
| Viewers (workspace room) | 100     | 568 ms        | 6 ms           | 9 ms        | 99/99     |

Scope honesty: this measures transport fan-out of presence messages on
loopback, not full Yjs CRDT sync under editor load. CRDT convergence
and zero lost acknowledged edits are proven by the E2E
`collab-doc`/`collab-canvas` specs (and re-run in the final gate).
Single-instance realtime (in-process, no Redis) is unchanged from
Wave B — horizontal scaling would need a shared pub/sub, out of scope.

## Presence expiry & reliability (code-verified)

- Presence entries expire on a 45 s TTL sweep driven by the 30 s
  heartbeat; disconnect removes presence immediately (covered since
  3.15.7, re-green in this run). The 45 s sweep itself is not waited
  out in tests — it is a timer on the server, cited here from
  `RealtimeService`.
- Reconnect/offline recovery and CRDT durability remain covered by the
  Wave B/C E2E batch (`collab-doc`, `collab-canvas`, `document-editor`,
  `canvas-freeform`) re-run at the final gate.
- Audit attribution: every collaboration mutation writes an
  `AuditEvent` with the acting user (activity feed projection verified
  in 3.15.16); hardening adds no new unaudited mutation paths.

## Limitations carried forward

- Benchmarks are loopback/sqlite figures; production p95 needs a real
  deployment profile.
- Realtime is single-process; the 100-viewer number is per-instance.
- Guest REST-only access (no realtime rooms) is by design from 3.15.19.
