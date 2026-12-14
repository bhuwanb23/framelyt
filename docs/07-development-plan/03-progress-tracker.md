# Progress Tracker — What Truly Works

Rule: "implemented" is not "works." A row moves only after a real run: service healthy, flow done end to end, tests pass.
Coding started Dec 14, 2026 on user instruction. Scope: Stage 1 Phases 1.1–1.8 built (user sends 1.9+ later). Plan copies live in `plans/stage-1-foundation/`. Project renamed **Framelyt** (user decision, Dec 14): visible product name and titles updated in code; `@onesource/*` package names intentionally kept to avoid a risky rename of every import. Historical docs still say OneSource — update later only if user asks.

## Stage 1 — Project Foundation

| Subphase | Target                             | State        | Proof (run Dec 14, 2026)                                                                                                                                                                                                               |
| -------- | ---------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1      | Repository and Monorepo Foundation | Done         | `pnpm build` 15/15; `pnpm typecheck` 16/16; Git repo on `main`                                                                                                                                                                         |
| 1.2      | Development Toolchain              | Done         | `pnpm lint` 15/15; `pnpm format`; Node 24 + pnpm 11.9.0 pinned; TS strict; Husky hooks                                                                                                                                                 |
| 1.3      | Frontend Foundation                | Done (shell) | `next build` compiled; routes `/`, `/login`, `/workspace`, `/workspace/[id]`, `/settings`; theme toggle + typed API client built. Browser click-test NOT done                                                                          |
| 1.4      | Backend Foundation                 | Done         | API started; `/health/ready` → 200 ok; bad route → standard `{error,path,timestamp}` shape                                                                                                                                             |
| 1.5      | Database Foundation (SQLite)       | Done         | `prisma migrate deploy` on clean DB ✓; seed run twice → still 1 user/1 workspace/1 project ✓; API reads seeded rows behind membership check (404 for foreign user)                                                                     |
| 1.6      | Shared Packages and Contracts      | Done         | DTOs + Zod schemas in `@onesource/shared`; API validates bodies with shared schemas; dependency rules in `04-package-dependency-rules.md`. Full OpenAPI→client generation not built (typed client is hand-written; OpenAPI docs exist) |
| 1.7      | Authentication Foundation          | Done         | Live check run: sign-up 200, sign-in 200, session 200, sign-out 200; anon list → 401; foreign workspace → 404; after logout → 401. Password reset mail + email verification sender are config-only (Stage 2)                           |
| 1.8      | IDE Workspace Shell                | Done (shell) | `next build` passes; layout (sidebar, tabs, AI panel shell, status bar) + 11 sections built. Browser click-through NOT done — user must open `/workspace/demo-workspace` to judge layout                                               |
| 1.9–1.16 | AI → Handoff                       | Not started  | Await user sending each phase. `compose.yaml` is Phase 1.14 — intentionally absent                                                                                                                                                     |

Stage 1 done only when §9 of the plan passes in one command (`docker compose up --build`, Phase 1.14).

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

- Stage 1 tool choices locked in code: Node 24, pnpm 11.9.0, Turbo 2, Next.js 15, NestJS 11, ESLint 9, Prettier 3, Prisma 6 + SQLite (user decision), Better Auth. AI/test choices land in their own phases (1.9, 1.13).
- Phases 1.9–1.16 detail not yet sent by user. Do not build them until sent.
- `*.tsbuildinfo` gitignored and untracked (user decision): TypeScript cache files, regenerated on every build like `node_modules`.
