# 190 — Stage 3.15 Waves D–H Final Validation (3.15.24)

Close-out for 3.15.13–3.15.24 (docs 185–189). No production code changed
by this step — validation only. **No commit** (working tree left for the
user to commit periodically, as usual).

## Final gate results (all proof-run 2026-12-26)

| Gate                                                                                      | Result                                                  |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Builds: shared / api / web                                                                | green (web: pre-existing exhaustive-deps warnings only) |
| Unit: api (`permissions` 7 + `structured-concurrency` 6)                                  | 13/13                                                   |
| Unit: shared (`test:unit`)                                                                | 74/74                                                   |
| API solo-per-file (`DATABASE_URL=file:./test.db`, 41 files)                               | **442 passed + 1 skipped of 443 its**                   |
| Cold E2E batch (`PLAYWRIGHT_CHANNEL=msedge --workers=1`, dist builds, ports killed first) | **14/14 passed**                                        |
| Endpoint smoke (`sweep-endpoint-smoke.mjs` vs dist API on `dev.db`)                       | ALL PASS, exit 0                                        |

API arithmetic reconciles exactly: Wave C close-out baseline was
434 passed + 1 skipped = 435 its; Waves D–G added 8 its in
`main.subphase-3.15.test.ts` (3.15.13-14, 15-16, 17-18, 19, 20, 21, 22, 23) → 442 + 1 = 443. The 1 skip is `graph-benchmark.test.ts`
(pre-existing, unchanged). Batch A main suites were run twice during
the gate (a script-parameter mishap re-ran them) — green both times.

E2E batch (14 specs, 1.6 min): `collaboration`, `collab-doc`,
`collab-canvas`, `collab-comments`, `collab-mentions`, `collab-reviews`,
`collab-inbox`, `collab-assistant`, `collab-sharing`, `collab-prefs`,
`collab-cross-studio`, `collab-journey-315` (new), plus regressions
`document-editor` and `canvas-freeform`.

## Five-person journey (spec steps 1–14)

New spec `tests/e2e/collab-journey-315.spec.ts`: five UI-signed-up
users (lead + 4 members), workspace/project/members seeded via API
(established collab-spec pattern), then every collaboration step
driven through the UI —

1. lead types in the shared roadmap doc; ana sees it live, types back
   (CRDT convergence both directions).
2. lead creates+labels a canvas shape; ben sees it, relabels; lead sees
   the edit without reload.
3. cy comments on a requirement entity tab (cross-studio target).
4. lead @-mentions ana; ana sees the rendered mention chip.
5. lead creates+submits a version-pinned review naming ana; ana
   starts and approves; lead sees APPROVED live.
6. Deterministic assistant "Summarize discussion" returns cy's exact
   recorded question; "Pending approvals" is labelled PENDING.
7. Guest share link created; anonymous visitor reads the roadmap;
   link revoked → "Link unavailable" immediately.
8. Member (dee) removed via API: REST access 404s immediately.
9. Disconnect/reconnect: ana types (lead sees it), ana's page closes,
   lead types more, ana reconnects and sees **all four markers**
   (JourneyAlpha, JourneyBeta, AnaReconnect, LeadAfterDrop) — zero
   lost acknowledged edits.
10. Audit inspection: activity feed attributes actions to named
    actors incl. review/comment events; ana's inbox carries the
    mention notification.

**Observed flake (reported, not hidden):** across the four journey
executions during validation, one run failed at step 1's reverse
direction — ana's keystrokes did not reach lead's editor within 20 s
(the other three runs, including the cold batch, passed that step and
the whole journey). This looks like a provider-connect race on the
second editor; it does not reproduce deterministically and the
underlying `collab-doc` spec (same pattern) passed in the batch.
Flagged here for future hardening attention rather than silently
absorbed.

## Quality metrics (spec §28 fixtures)

| Metric                  | Target                | Evidence                                                                                                                              |
| ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Unauthorized access     | 0                     | Journey asserts anonymous+revoked-member REST denied; 3.15.23 API it: outsider 404 on 7 workspace surfaces; smoke outsider checks 404 |
| Stale approvals         | 0                     | 3.15.13-14 API it: approve against newer version → 409, never silent                                                                  |
| Duplicate notifications | 0                     | 3.15.23 API it: submit→changes→resubmit same version = exactly 1 `review.requested`                                                   |
| Lost acknowledged edits | 0                     | Journey step 9 reconnect markers all present; `collab-doc` E2E                                                                        |
| CRDT convergence        | deterministic fixture | `collab-doc` + `collab-canvas` E2E both directions                                                                                    |
| Audit attribution       | 100%                  | Activity feed actor names (3.15.16 API it + journey step 14)                                                                          |
| Guest violations        | 0                     | 3.15.19 API it: scope enforcement, revocation immediacy; journey step 8                                                               |

## Migrations deployed this round (test.db + dev.db)

`20261225200000_collaboration_reviews`,
`20261225203000_collaboration_notifications` (repaired in place after
a migration-generation mishap — see doc 186),
`20261225210000_collaboration_agent_takeover`,
`20261225213000_collaboration_sharing`.

## Limitations carried forward (unchanged from Waves A–C)

- Realtime is in-process (single instance, no Redis pub/sub); the
  doc-189 benchmark numbers are loopback/sqlite figures, not
  production p95 guarantees.
- The AI assistant is deterministic (no free-text generation) by
  user-confirmed design; share links are read-only by design
  (commenting requires a guest account).
- Cross-studio taxonomy covers artifacts, requirements, decisions,
  tasks, projects; tabs without an entity target (e.g. research)
  have no collaboration panel mount yet (doc 188).
- One transient second-editor sync delay observed in the journey
  (above) — worth a provider-connect race investigation if it recurs.
