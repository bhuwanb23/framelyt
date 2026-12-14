# Phase 1.15: CI/CD Foundation

User text received Dec 14, 2026. Goal: detect broken changes before merge.

## Build decisions (this repo)

- `.github/workflows/ci.yml`: lint, format check, typecheck, test with Postgres and Redis services, build, secret scan, audit, artifacts.
- Separate e2e job installs Chromium and runs the Playwright smoke test.
- Deployment beyond staging contracts is a later milestone.

## Acceptance

Workflow file is committed. First real PR run is the proof. Branch protection must be enabled in GitHub settings by the repo owner.
