# Stage 2 Architecture

Stage 2 is done. This file maps the layers that exist. Dates: Dec 14, 2026.

## Diagram (text)

```text
Web (Next.js, apps/web)
  Workspace shell: projects, Product Brain panel, Artifacts, Knowledge,
  Context, Agent demo, Approvals review panel
        |  fetch with session cookie
        v
API (NestJS modular monolith, apps/api, prefix /api/v1)
  workspaces/ projects/     -> workspace domain, roles, lifecycle (2.1)
  product-brain/            -> Product Brain entities + sources (2.2)
  artifacts/                -> versioned artifacts + revisions (2.3)
  knowledge/                -> ingest + keyword search (2.4)
  context/                  -> AI context assembly, prompt only (2.5)
  agent/                    -> runs, tools, staged changes, approvals (2.6, 2.7, 2.11)
  relationships/            -> graph edges, trace (2.9)
  changes/                  -> change records, diffs, impact (2.10)
  events/                   -> outbox, dispatch, diagnostics (2.8)
  ai/ jobs/ health/ auth/ users/
        |  Prisma
        v
SQLite (packages/database/prisma/dev.db)  -- 19 models, see 02-database-schema.md
Worker (apps/worker): BullMQ path coded, in-process fallback locally
Shared contracts: packages/shared (Zod schemas for every layer)
```

## Request flow example

1. Member creates an entity. API checks workspace role. Viewer writes get 403. Outsider gets 404.
2. Artifact edit inside a service transaction writes a new revision and emits an outbox event in the same transaction (2.8).
3. Agent `artifact.update_draft` never writes. It stages a change (2.7) with a linked approval request (2.11).
4. Owner/admin approves. Service re-checks role and base version, writes the artifact through the artifact service (new revision, change record 2.10, outbox event 2.8), marks APPROVED then APPLIED, writes audit rows at each step.

## Cross-cutting rules

- Deny by default. Non-member gets 404. Wrong role gets 403. Stale version gets 409.
- Errors use one shape: `{error:{code,message,category,details?},requestId?,path,timestamp}`.
- Every write path that matters writes an `AuditEvent` row. There is no audit read route yet (see 09-known-limitations.md).
- Logs redact secret-shaped keys. Request IDs come from middleware. No trace exporter is wired.

## Not built in Stage 2 (by design)

- Studios (Document, Canvas, Roadmap, Research), presentations, analytics UI.
- External integrations (GitHub, Slack, Drive). Jobs exist, integrations do not.
- Real AI model calls in the product flow. The test provider is the default. Mode ASK/PLAN/AGENT runs caller-supplied steps; no model tool-calling exists yet.
- Live agent chat in the web shell. Panels call real APIs; there is no streaming or model reasoning loop.
