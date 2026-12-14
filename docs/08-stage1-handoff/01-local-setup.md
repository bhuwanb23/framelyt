# Local Setup Guide (Stage 1)

## Requirements

- Node 24.
- pnpm 11.9.0 (pinned by `packageManager`). Use Corepack.
- Chrome is already installed on this machine.

## Normal start (no Docker)

```bash
pnpm install
pnpm --filter @onesource/database db:migrate
pnpm --filter @onesource/database db:seed
pnpm build
pnpm dev
```

Web runs at `http://localhost:3000`. API runs at `http://localhost:4000/api/v1`.

## Docker start (Phase 1.14)

Docker was not available on the build machine. The files are written and checked by reading, not by running.

```bash
docker compose up --build
```

Warning: `docker compose down -v` deletes local volumes. Use it only on disposable data.

## Environment

Copy `.env.example` values into a real `.env` file. Never commit a real `.env`.

- `BETTER_AUTH_SECRET` must be long in production.
- `CORS_ORIGINS` must list real origins in production.
- `OPENAI_API_KEY` stays empty for the fake test provider.
- `DATABASE_URL` points to SQLite today. Phase 1.5 chose SQLite. Postgres is ready in Compose for later stages.
