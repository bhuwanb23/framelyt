# Phase 1.14: Docker Development Environment

User text received Dec 14, 2026. Goal: reproducible local startup.

## Build decisions (this repo)

- One `Dockerfile` with web, api, worker targets.
- `compose.yaml` with web, api, worker, postgres, redis, and a one-shot migrate step.
- SQLite stays the app database (Phase 1.5 user decision). Postgres and Redis run for later stages.
- Docker is not installed on the build machine. Files are written and read-checked only. Live run is NOT done.

## Acceptance

Deferred until a machine with Docker runs `docker compose up --build`.
