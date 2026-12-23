# 121 — Import/Export & Integration Contracts (Stage 3.10.22)

Status: **Complete** (contracts + API + UI + tests). **Contracts only — no live sync** anywhere; integration state is manual.

## What shipped

### Shared engines (`packages/shared/src/tasks.ts`)

- `TASK_EXPORT_COLUMNS` (stable order: key, title, kind, type, status, priority, assigneeId, dueDate, estimateValue, estimateUnit, estimateUncertain) and pure `exportTasks(rows, format)` for `csv | json | md` (CSV quoting, MD pipe escaping — round-trippable).
- `parseTaskImport(format, text)` → normalized rows + per-row errors (`title` required; kind/type/priority/status/unit enum-checked; estimate numeric ≥ 0; dueDate must be ISO date). Invalid rows are reported with 1-based row numbers and excluded; valid siblings survive. Malformed JSON → single row-0 error.
- Integration contract state machine: `NOT_CONNECTED → CONNECTING → CONNECTED ⇄ SYNCING`, `ERROR → CONNECTING`, `* → DISCONNECTED → CONNECTING`; `canTransitionIntegration(from, to)` (same-state allowed). Provider enum `JIRA | LINEAR | GITHUB | CUSTOM`; DTO carries `fieldOwnership` map + `lastSyncedRevision`.

### Schema (migration `20261223130000_stage31022_integrations`)

- `IntegrationContract` (projectId, workspaceId, provider, externalProjectKey, state default `NOT_CONNECTED`, fieldOwnershipJson, lastSyncedRevision).

### API (`TasksService` + controller)

- `GET projects/:id/tasks/export?format=csv|json|md` — download stream (viewer read OK; bad format 400).
- `GET projects/:id/tasks/export.pdf` — minimal hand-rolled single-page PDF (no new deps; lines capped, rest points to CSV).
- `POST .../tasks/import/preview` — dry run `{format, totalRows, validRows, errors, rows}` (member+; creates nothing).
- `POST .../tasks/import/confirm` — any row error aborts all (400, nothing created); clean payload creates via the normal `createTask` path (missing estimate → uncertain 1-POINTS placeholder).
- `GET/POST projects/:id/integrations`, `PATCH .../integrations/:id` — create in `NOT_CONNECTED`; PATCH validates transitions (illegal → 400), can set `lastSyncedRevision`. **No sync route exists by design** (test asserts `POST .../integrations/:id/sync` → 404).

### UI (execution-studio `io-panel`)

- Export buttons (CSV/JSON/MD/PDF) → blob download.
- Import wizard: file pick (auto-format by extension) or paste → Preview (valid/error counts + first rows) → Confirm (disabled while errors).
- Integrations: create form (provider + external key), contract cards with state badge, legal-transition buttons, last-synced revision; "contracts only — no live sync" note.

## Tests

- Unit: CSV quoting + round-trip fidelity (titles/priority/estimate/assignee/dueDate preserved), JSON + MD (pipe escape) round-trips, per-row malformed reporting (row numbers), malformed JSON, state-machine legality matrix.
- API `Subphase 3.10.22`: all three exports contain seeded tasks, bad format 400, outsider 404; PDF streams `%PDF`; preview creates nothing + viewer 403; confirm with bad row → 400 atomic; confirm clean → 2 created; contract lifecycle NOT_CONNECTED→CONNECTING→CONNECTED→SYNCING with revision, illegal jump 400, missing id 404, sync endpoint absent.

## Out of scope (unchanged)

Live Jira/Linear/GitHub sync, webhooks, scheduled sync, multi-page PDF, import update/upsert semantics (create-only).
