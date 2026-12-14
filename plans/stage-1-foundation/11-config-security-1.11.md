# Phase 1.11: Configuration and Security

Goal: safe, predictable configuration across environments.

## User text (as sent)

- 1.11.1 Environments: local, automated test, staging, production.
- 1.11.2 Environment schema: validate required variables at startup.
- 1.11.3 Secret rules: no committed API keys, no secrets in frontend bundles,
  no credentials in logs, `.env.example` placeholders only.
- 1.11.4 Security baseline: CORS allowlists, request body limits, auth rate
  limits, input validation, secure HTTP headers, dependency vulnerability
  checks, secret scanning, safe error responses.
- 1.11.5 Agent security contracts (future permission categories):
  read workspace, create draft, modify artifact, execute external tool,
  access external source, publish or share. No autonomous execution yet.

Acceptance gate: missing configuration fails clearly, secrets remain
server-side, basic security checks pass.

## Build decisions (this repo)

- One server env schema in `packages/config` (Zod). Nest validates it at
  startup. A missing required value stops startup with plain messages.
- `NODE_ENV` selects rules: production requires a long auth secret and
  explicit CORS origins. Local/test stay easy.
- CORS becomes an allowlist from `CORS_ORIGINS` (defaults to the local web app).
- Body limit 1 MB. Secure headers middleware on the API. Simple in-memory
  rate limit on auth sign-in/sign-up paths.
- `scripts/check-secrets.mjs` scans tracked text files for key-like patterns.
  Root script: `pnpm security:check`. Dependency audit stays a manual
  `pnpm audit` step (documented, not faked).
- Permission categories are shared enums/types only. Nothing executes them.
