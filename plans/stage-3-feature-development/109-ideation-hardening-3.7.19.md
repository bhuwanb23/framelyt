# Stage 3.7.19 — Security, Reliability & UX Hardening (Implementation Plan)

Status: Implemented against §23 of `docs/plans/stage_3.7.md` (subphase 3.7.19). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and mostly a _verification_ subphase for ideation because the inherited platform guarantees (AuthGuard on every route, `AuthorizationService` outsider-404/viewer-403, the single error envelope, global rate limits, gateway token caps) already cover the blueprint's hardening list. The journey spec's §12 authz matrix proves it end-to-end against live ideation routes, and exercising it surfaced one real product bug (below).

## 2. Design

- **Authz matrix** (in `tests/e2e/ideation-journey.spec.ts` §12, API-level with real sign-ups): anonymous → 401 on `GET /ideas/:id`, `PATCH /ideas/:id`, `POST /concepts/:id/decisions`; outsider (fresh account) → 404 on list/get/concepts/PATCH/decision with **schema-valid** bodies (validation pipe runs before the service, so malformed bodies 400 for everyone — the matrix sends `expectedVersion`-complete PATCHes to prove the 404 is authz, not validation); viewer (second account added to the workspace with role `viewer`) → 200 on reads, 403 on PATCH idea, POST decision, POST comment.
- **One error shape**: asserted on the outsider 404 — `{error:{code,message,category}, requestId, path, timestamp}` (the platform envelope, not Nest's default `{statusCode,message}`).
- **Rate-limit/budget guards**: unchanged platform behavior — `RATE_LIMIT_MAX`/`AUTH_RATE_LIMIT_MAX` env guards on the API and per-call `maxTokens` caps on every ideation AI surface (4000–6000). No ideation-specific limiter added; nothing in the matrix required one.
- **Bounded queries (perf sanity)**: `listIdeas` take 200; revisions/activity take 100; challenge findings capped at 40. No unbounded ideation query exists.
- **UX states**: every ideation panel already ships empty/loading/error states from Waves A–F; Wave G verified them implicitly via the journey (no new UX code).

## 3. Tests and gate

| Gate                                                                                                | Result |
| --------------------------------------------------------------------------------------------------- | ------ |
| Journey spec §12 authz matrix (anon 401 ×3, outsider 404 ×5 + error shape, viewer 200/403 ×4)       | pass   |
| Debug probe `brag-output/work/ideation-authz-debug.mjs` (outsider PATCH → 404, owner control → 200) | pass   |

## 4. Honest deferrals

No dedicated ideation rate limiter (platform env guards suffice at current scale). No load/perf harness run — bounded-query review only. Bug found & fixed during hardening: challenge/compare audits stamped the **evaluation row id** as `entityId`, so `concept.evaluated` never appeared in the idea activity feed; audits now stamp the concept id (evaluation id preserved in metadata) — this is also what the blueprint's event list (§3.7.1) implies. Flake noted: running all 7 ideation specs in parallel produced 2 setup-phase timing failures (project-create visibility under load); both pass serially — prefer `--workers=1` for the ideation suite.
