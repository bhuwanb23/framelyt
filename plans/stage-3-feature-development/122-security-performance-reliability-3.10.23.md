# 122 — Security, Performance & Reliability (Stage 3.10.23)

Status: **Complete** (perf budgets measured + hotspot fixed; hardening sweep green). Benchmark harness kept at `apps/api/perf-bench.mjs` (scratch `perf.db`, own server on :4100, results in `perf-results.json`).

## Performance results (final run, warm caches)

Seeded via Prisma `createMany`: 100 / 200 / 500 / 1k / 2k / 10k-task projects + a 500-node BLOCKS chain. HTTP measurements (p95):

| Path                                    | Budget  | Measured p95 | Verdict                  |
| --------------------------------------- | ------- | ------------ | ------------------------ |
| Task lookup `GET /tasks/:id`            | < 200ms | **8ms**      | ✓                        |
| List 2k `GET /projects/:id/tasks`       | < 500ms | **52.5ms**   | ✓                        |
| List 10k                                | < 500ms | **190ms**    | ✓ (after fix; was 808ms) |
| Board-200 (list + client `filterTasks`) | < 2s    | **9.8ms**    | ✓                        |
| Dependency graph 500 nodes              | < 1s    | **41.3ms**   | ✓                        |
| CSV export 1,000 rows                   | < 5s    | **17.5ms**   | ✓                        |

Run-to-run variance on this Windows/SQLite setup is real (10k list went 808 → 603 → 220 → 190ms across runs as caches warmed); the fix below was validated by an in-process profile that isolates server cost from cache state.

### Hotspot found & fixed: `TasksService.listTasks`

- Profile at 10k tasks: `findMany` + verifications include ≈ 626ms; `findMany` plain ≈ 526ms; explicit-select ≈ 490ms; **`$queryRawUnsafe` parameterized SELECT ≈ 312ms**; PASSED-verifications side query ≈ 11ms.
- Fix: `listTasks` now runs a parameterized raw `SELECT` of exactly the DTO columns (same WHERE filters + `priorityRank, createdAt` order) and computes `verified` from one light `taskVerification` side-query (Set lookup), instead of Prisma hydration + nested include. Raw rows are coerced to `TaskRow` (Date/number/boolean) before the unchanged `toDto`.
- `getDependencyGraph` was already 2 queries + in-memory compute — no change needed.

## Hardening

### Payload caps (all enforced, now sweep-tested)

- Comment body ≤ 10,000 chars; attachment `sizeBytes` ≤ 10MB (`MAX_ATTACHMENT_SIZE_BYTES`); import content ≤ 2,000,000 chars — each returns 400 over cap.
- **Transport/body-limit bug found & fixed:** the effective JSON body limit was 1mb, not the intended value — `BODY_LIMIT` defaulted to `"1mb"` in `packages/config`'s server-env schema (validated defaults are written back to `process.env`), which made the 3.10.22 import cap (2M chars) unreachable (413 before Zod). Fixed: default → `"3mb"` in `packages/config` + `.env.example`; `bodyParser: false` at app creation in `main.ts` and the test bootstrap so Nest's default parser can't shadow the configured one. Oversize bodies fail before routing (413); schema caps then return 400.

### Rate limiting

Already wired globally (`rateLimitMiddleware` in `main.ts`): 300 req/min per IP, 20/min on auth paths (`/auth/sign-in|sign-up`), 429 with the standard error envelope. No new hooks needed; existing suite behavior unchanged.

### Authorization sweep (API `Subphase 3.10.23`)

- **Outsider → 404** on every task-surface path probed: task read, comments list, notifications, export, integrations list, transition, comment create, brief, bulk-edit, import-confirm (existence never leaks).
- **Viewer → 200** on reads (task, comments, export, integrations); **viewer → 403** on transition, comment, attachment upload, bulk-edit, import-confirm, integration create, saved-filter create.
- **Error envelope consistent** across 400/403/404: same top-level keys, `error.code` string, `path` + `timestamp` present.

### Queue fallback verification

`GET /api/v1/health/diagnostics` reports `queue: "in-process fallback"` with `checks.redis: "not-configured"` when `REDIS_URL` is unset — `JobsService.getQueue()` returns undefined and jobs execute in-process with identical contracts (existing job/retry tests run Redis-less and pass). No change needed; now asserted by the sweep test.

## Tests

- API `Subphase 3.10.23` (sweep + caps + envelope + diagnostics) green. Perf numbers from `apps/api/perf-bench.mjs` runs (kept harness; scratch DB deleted).

## Out of scope (unchanged)

Redis-backed queue provisioning, WAF/edge rate limiting, pagination of the task list (contract unchanged; raw-query fix meets budget at 10k), load testing beyond single-node budgets.
