# Progress Tracker — What Truly Works

Rule: "implemented" is not "works." A row moves only after a real run: service healthy, flow done end to end, tests pass.
No code written yet (user gate). Everything below is true today.

## Stage 1 — Project Foundation

| Subphase | Target | State | Proof needed |
|---|---|---|---|
| 1.1 | Monorepo skeleton + Docker skeleton | Not started | Folders exist; decision log started |
| 1.2 | Web + API + PostgreSQL + worker start together | Not started | `docker compose up --build` succeeds |
| 1.3 | Health checks per service | Not started | Each service reports alive |
| 1.4 | Auth foundation | Not started | Sign-in works locally |
| 1.5 | AI provider abstraction (gateway stub) | Not started | One call path, no provider locked in features |
| 1.6 | Shared types/schemas + test framework + CI foundation | Not started | One shared type used both sides; one test runs in CI |

Stage 1 done only when §9 of the plan passes in one command.

## Stage 2 — Core Platform Layers

| Layer | State | Proof needed |
|---|---|---|
| Workspace + Project management | Not started | Create workspace/project via API + UI |
| Product Brain foundation | Not started | Store and retrieve one Brain item with source link |
| Artifact storage | Not started | Save an artifact; reopen it |
| AI model gateway | Not started | One model call through the gateway |
| Agent tool framework | Not started | One safe tool call with approval boundary |
| Event/change tracking | Not started | One change logged with actor |
| Permissions + sandbox | Not started | AI write stays a proposal until approved |

## Stage 3 — Features 1–16

See `02-feature-registry.md`. All Planned. A feature moves only with full-gate proof (UI, backend, database, Brain link, tests, no regression, docs updated).

## Blockers / unknowns

- Stage 1 tool choices (versions, auth method, AI providers, test runner) — lock in Subphase 1.1, record why.
- Coding start waits for user word: "start Stage 1".
