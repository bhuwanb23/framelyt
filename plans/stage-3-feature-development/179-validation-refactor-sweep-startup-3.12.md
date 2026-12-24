# 179 — Validation & Refactor Sweep: startup diagnosis + schema parity (pre-3.12.19-resume sweep)

Follows doc 178. The sweep pauses feature work to (S0) fix dev-server startup,
(S0b) restore migration parity, (S1) run the full validation matrix, then
(S2–S4) split mega-files behavior-preservingly. Numbers note: the sweep was
planned before 3.12.19–24 landed; those are complete (docs 173–178), so sweep
docs number from 179.

## S0 — `pnpm dev` was broken; three fixes

Reproduced from clean state (ports 3000/4000 killed first): turbo started
web/worker, but the API leg crashed immediately:

```
Error: Cannot find module './ai.controller.js'  (apps/api/src/ai/ai.module.ts:2)
```

Root cause: API source imports use explicit `.js` extensions (204+ files) —
correct for `tsc` output, unresolvable under ts-node's CJS loader.
`ts-node --prefer-ts-exts` does **not** remap explicit `.js` specifiers
(verified empirically). Fixes applied:

1. `apps/api/package.json`: `dev` script `ts-node src/main.ts` →
   `tsx src/main.ts` (`tsx ^4.19.0` was already a devDependency; it remaps
   `.js`→`.ts` and boots Nest cleanly). Production path unchanged
   (`node dist/main.js` from `tsc` build).
2. `turbo.json`: `dev` task gained `"dependsOn": ["^build"]` — previously
   packages raced with no guarantee that `@onesource/shared` /
   `@onesource/ai-core` dists existed (fresh-clone `pnpm dev` would fail on
   missing dists even with the loader fixed).
3. `apps/api/src/main.test.ts:18`: `DATABASE_URL ??= "file:../../packages/database/prisma/test.db"`
   → `"file:./test.db"`. Prisma resolves relative sqlite URLs against the
   schema directory, so the old default silently created a junk nested
   `packages/packages/...` database whenever the env var was unset. This was
   the only relative-sqlite trap in the repo (audited all `file:../` defaults).

Verified after fixes: full `pnpm dev` from clean state → web `Ready`, API
`Nest application successfully started`, worker logs its designed
`REDIS_URL is not set. Worker is idle` warning; `GET :4000/api/v1/auth/get-session`
→ 200, `GET :3000/` → 200. Turbo dev scope is exactly three real servers
(api `tsx`, web `next dev`, worker `tsc && node dist/main.js`); every other
package's `"dev"` grep hit was `devDependencies`.

Env audit: no root `.env` and no `apps/web/.env` exist (only `.env.example`
template + `packages/database/.env` with `DATABASE_URL="file:./dev.db"`).
The stack boots on defaults (Prisma loads the database package `.env`; web
defaults `NEXT_PUBLIC_API_URL` to `http://localhost:4000/api/v1`; API port
defaults to 4000), but better-auth logs `BETTER_AUTH_SECRET` warnings and
sessions do not survive restarts without one. API port resolution:
`apps/api/src/main.ts` (`config.get("API_PORT") ?? env ?? 4000`).

### The one documented startup sequence

```bash
# once per clone (and after schema changes):
cp .env.example .env        # set a real BETTER_AUTH_SECRET (32+ chars)
pnpm install
pnpm --filter @onesource/database db:migrate   # or db:push during feature work

# daily driver (dev, hot reload):
pnpm dev                    # turbo: shared/ai-core builds first (^build),
                            # then api (tsx :4000), web (next dev :3000),
                            # worker (idle unless REDIS_URL set)

# production-shaped (what Playwright uses):
pnpm build                  # turbo build, dependsOn ^build
pnpm --filter @onesource/api start    # node dist/main.js :4000
pnpm --filter @onesource/web start    # next start :3000
```

Notes: pnpm prints PowerShell `NativeCommandError` noise on **success**
(exit 0 = green). If :3000/:4000 are stale from a crashed run, kill the
listeners before restarting (`reuseExistingServer` will otherwise serve the
stale process). API tests must run with `DATABASE_URL=file:./test.db`.

## S0b — migration parity restored (GraphChangeProposal et al.)

The repo had 59 migrations, but `GraphChangeProposal` (+ `Project.taskKeyCounter`
and further column drift) had landed via `prisma db push`. Playwright's
webServer runs `prisma migrate deploy`, so a fresh DB missed those tables and
graph endpoints 500'd there. `prisma migrate dev` cannot repair this
non-destructively (it demands a database reset because db-push history
diverges). Instead:

- `prisma migrate diff --from-migrations prisma/migrations
--to-schema-datamodel prisma/schema.prisma --script` produced the exact
  missing delta (413 lines: `CREATE TABLE graph_change_proposals` + its
  `(projectId, status)` index, plus SQLite table-rebuilds for the db-pushed
  column drift, incl. `taskKeyCounter`).
- Committed as migration `20261224183500_schema_parity_graph_change_proposals`
  (60th). Gotcha hit: capturing the diff through PowerShell produced a
  UTF-16LE file that Prisma rejected at the final statement; rewritten UTF-8.
- Existing `dev.db`/`test.db` were verified already schema-shaped
  (`migrate diff --from-url ... --to-schema-datamodel` = empty), then
  baselined with `migrate resolve --applied` for the new migration so future
  `migrate deploy` runs are no-ops on them. `dev.db` backup kept out-of-tree
  during the operation (`packages/database/brag-output-dev-backup-20261224.db`,
  delete after next successful boot).

Verification (scratch DB, deleted after): fresh `prisma migrate deploy`
(60 migrations) → shape diff vs schema = _empty migration_ → API dist boot on
it → smoke script: signup 200 → workspace 201 → project 201 → `GET
/projects/:id/graph` 200 (0 nodes) → `GET .../graph/health` 200 → outsider
graph 404. All pass. Both startup paths (dev `tsx` and prod `dist`) and both
provisioning paths (`db push` state, `migrate deploy` fresh) now converge.

## S1 — validation matrix

(Filled in below as runs complete.)

- Builds: `@onesource/shared` ✓, `@onesource/api` ✓, `@onesource/web` ✓.
- Unit `graph-contracts.test.ts`: 81/81 ✓.
- API suite vs `test.db` (`DATABASE_URL=file:./test.db`): unit 81/81,
  rest-of-suite 225/225 (24 files), `main.test.ts` solo 106/106 — total **412**,
  matching the Wave H baseline exactly.
  - Flake recorded: the first solo run failed 1/106 — Phase 2.8 outbox
    dispatch (`delivered` 1 < 2) while other light scans were running on the
    box; an immediate idle-machine rerun passed 106/106. The assertion races
    background outbox auto-dispatch under load; pre-existing, unrelated to S0
    (no events code touched). Note `-t "Phase 2.8"` solo is **not** a valid
    repro: most its reuse the shared `cookie` captured by the 4th test, so
    filtered runs 401 at setup — the split in S2 must give every sibling file
    its own registration instead of inheriting this coupling.
  - The full-parallel suite remains contention-sensitive on this machine
    (early-test sqlite timeouts); solo `main.test.ts` + parallel rest is the
    deterministic path (as at the Wave H gate).
- Cold E2E batch (`PLAYWRIGHT_CHANNEL=msedge`, `--workers=1`, ports killed
  first): **5 passed (1.9m)** across `impact-graph`, `execution-studio`,
  `canvas-ide`, `document-editor` — this also proves the Playwright webServer
  path (`migrate deploy` on `dev.db` + api `start` + web `next start`) works
  cold with the S0b parity migration baselined.
- Endpoint smoke (S1b): scripted sweep against the dist-booted API on
  `test.db` (seeded via API: signup → workspace → project → 3 entities →
  2 relationships): **all 45 checks pass, zero 500s**. Covered all 24 graph
  routes (projection, expand, trace, analysis, health, impact, scenario
  simulate, compare CURRENT/SCENARIO + CURRENT/HISTORY, proposals
  create/list/get/submit/self-approve-403/proposer-reject-403/
  apply-after-reject-409/cancel, history, freshness, entity timeline, both
  ask routes, suggestions + bogus-key 404s), core CRUD (workspace/project/
  entity/relationship create, entity PATCH rename with `expectedVersion`),
  outsider sweep (9 routes → 404, no seeded titles leaked), anonymous → 401.
  Script kept at `brag-output/work/sweep-endpoint-smoke.mjs` for reuse.
