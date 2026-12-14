# Progress Tracker — What Truly Works

Rule: "implemented" is not "works." A row moves only after a real run: service healthy, flow done end to end, tests pass.
Coding started Dec 14, 2026 on user instruction. Scope now: Stage 1 Phases 1.1–1.16 built; Stage 2 overview received, detail pending. Plan copies live in `plans/stage-1-foundation/` and `plans/stage-2-core-platform/`. Project renamed **Framelyt** (user decision, Dec 14): visible product name and titles updated in code; `@onesource/*` package names intentionally kept to avoid a risky rename of every import. Historical docs still say OneSource — update later only if user asks.

## Stage 1 — Project Foundation

| Subphase | Target                                     | State             | Proof (run Dec 14, 2026)                                                                                                                                                                                                                                                                                      |
| -------- | ------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1      | Repository and Monorepo Foundation         | Done              | `pnpm build` 15/15; `pnpm typecheck` 16/16; Git repo on `main`                                                                                                                                                                                                                                                |
| 1.2      | Development Toolchain                      | Done              | `pnpm lint` 15/15; `pnpm format`; Node 24 + pnpm 11.9.0 pinned; TS strict; Husky hooks                                                                                                                                                                                                                        |
| 1.3      | Frontend Foundation                        | Done (shell)      | `next build` compiled; routes `/`, `/login`, `/workspace`, `/workspace/[id]`, `/settings`; theme toggle + typed API client built. Browser click-test NOT done                                                                                                                                                 |
| 1.4      | Backend Foundation                         | Done              | API started; `/health/ready` → 200 ok; bad route → standard `{error,path,timestamp}` shape                                                                                                                                                                                                                    |
| 1.5      | Database Foundation (SQLite)               | Done              | `prisma migrate deploy` on clean DB ✓; seed run twice → still 1 user/1 workspace/1 project ✓; API reads seeded rows behind membership check (404 for foreign user)                                                                                                                                            |
| 1.6      | Shared Packages and Contracts              | Done              | DTOs + Zod schemas in `@onesource/shared`; API validates bodies with shared schemas; dependency rules in `04-package-dependency-rules.md`. Full OpenAPI→client generation not built (typed client is hand-written; OpenAPI docs exist)                                                                        |
| 1.7      | Authentication Foundation                  | Done              | Live check run: sign-up 200, sign-in 200, session 200, sign-out 200; anon list → 401; foreign workspace → 404; after logout → 401. Password reset mail + email verification sender are config-only (Stage 2)                                                                                                  |
| 1.8      | IDE Workspace Shell                        | Done (shell)      | `next build` passes; layout (sidebar, tabs, AI panel shell, status bar) + 11 sections built. Browser click-through NOT done — user must open `/workspace/demo-workspace` to judge layout                                                                                                                      |
| 1.9–1.12 | AI, Worker, Config/Security, Observability | Done              | Live check run Dec 14: health/ready/diagnostics ok; anon AI 401; authed models 200 provider=test; generate 201 fake reply; job ping completed; job fail attempts=3 status=failed; validation 400 with category + requestId; security headers present. Redis live run NOT done (no Redis here, user said skip) |
| 1.13     | Testing Infrastructure                     | Done              | Vitest unit tests pass (shared 11, config 5, observability 4, ai-core 5, worker 2); Supertest API integration 8 tests pass on `test.db`; Playwright smoke passes with system Chrome: register → workspace → shell → sign out                                                                                  |
| 1.14     | Docker Environment                         | Done (files only) | `Dockerfile` + `compose.yaml` written and read-checked. Live `docker compose up --build` NOT done — Docker absent on this machine (user said skip Redis/Docker testing)                                                                                                                                       |
| 1.15     | CI/CD Foundation                           | Done (files)      | `.github/workflows/ci.yml` written: lint, format, typecheck, test with Postgres/Redis services, build, secret scan, audit, artifacts, e2e job. First PR run is pending proof; branch protection is a GitHub settings step                                                                                     |
| 1.16     | Final Integration and Handoff              | Done (local)      | Clean gates pass locally (build, typecheck, lint, tests, E2E, secret scan). Docs in `docs/08-stage1-handoff/`. Docker full-stack proof deferred with 1.14                                                                                                                                                     |

Stage 1 done locally (Dec 14, 2026) except the deferred Docker live proof (Phase 1.14). Stage 2 overview received Dec 14, 2026. Do not code Stage 2 until user sends subphase detail and says to start.

## Stage 2 — Core Platform Layers

| Layer                          | State       | Proof needed                                       |
| ------------------------------ | ----------- | -------------------------------------------------- |
| Workspace + Project management | Not started | Create workspace/project via API + UI              |
| Product Brain foundation       | Not started | Store and retrieve one Brain item with source link |
| Artifact storage               | Not started | Save an artifact; reopen it                        |
| AI model gateway               | Not started | One model call through the gateway                 |
| Agent tool framework           | Not started | One safe tool call with approval boundary          |
| Event/change tracking          | Not started | One change logged with actor                       |
| Permissions + sandbox          | Not started | AI write stays a proposal until approved           |

## Stage 3 — Features 1–16

See `02-feature-registry.md`. All Planned. A feature moves only with full-gate proof (UI, backend, database, Brain link, tests, no regression, docs updated).

## Blockers / unknowns

- Stage 1 tool choices locked in code: Node 24, pnpm 11.9.0, Turbo 2, Next.js 15, NestJS 11, ESLint 9, Prettier 3, Prisma 6 + SQLite (user decision), Better Auth, Vitest 3, Supertest, Playwright. BullMQ path coded; live Redis proof deferred (no Redis here).
- Phases 1.9–1.16 detail received from user and built (Dec 14, 2026). Stage 2 = 12 subphases (2.1–2.12), 68 units. Overview only so far. Do not start coding until user sends detail.
- `*.tsbuildinfo` gitignored and untracked (user decision): TypeScript cache files, regenerated on every build like `node_modules`.
