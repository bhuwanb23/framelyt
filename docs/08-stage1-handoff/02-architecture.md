# Architecture Overview (Stage 1)

Framelyt will be an AI-native Product Development IDE. Stage 1 built the foundation only.

## Parts

- `apps/web`: Next.js web app. Login page, workspace list, IDE shell.
- `apps/api`: NestJS API. Prefix `/api/v1`. Auth routes under `/api/v1/auth/*`.
- `apps/worker`: background job worker. BullMQ when Redis exists. Idle with a clear log when Redis is absent.
- `packages/shared`: one contract set. DTOs, Zod schemas, job records, retry helper, permission categories.
- `packages/config`: one server env schema. Startup fails clearly on bad values.
- `packages/observability`: Pino logs with secret redaction, request IDs, error categories, tracing boundary.
- `packages/ai-core`: one provider interface. OpenAI-compatible adapter, test adapter, prepared stubs.
- `packages/database`: Prisma with SQLite. User, Session, Account, Verification, Workspace, Membership, Project, AuditEvent.

## Dependency rule

Shared depends on nothing internal. Config, observability, and AI core do not depend on each other. The API wires them together.

## Main flows

- Register or sign in with Better Auth. Session cookie is HTTP-only.
- Workspace lists are owner-only. Foreign workspace reads return 404, so existence stays hidden.
- AI calls go through `/api/v1/ai/*`. The default provider is the fake test provider until a real key is set.
- Jobs go through `/api/v1/jobs/*`. Diagnostics prove submit, complete, fail, and retry.
- Every response carries a request ID. Errors carry a category word.
