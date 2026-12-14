# Phase 1.2: Development Toolchain (as sent by user)

Goal: development is reproducible across machines.

## 1.2.1 Runtime standardization

- Pinned Node.js LTS version.
- Pinned pnpm version.
- TypeScript strict mode.
- Shared TypeScript configuration.
- Consistent package manager usage.

## 1.2.2 Code quality

- ESLint.
- Prettier.
- Import ordering.
- Unused-code checks.
- Consistent naming conventions.
- Formatting scripts.

## 1.2.3 Git quality controls

- Husky or equivalent Git hooks.
- lint-staged.
- Commit message conventions.
- Pull request template.
- Issue templates.

## 1.2.4 Developer commands

- `pnpm dev`
- `pnpm build`
- `pnpm lint`
- `pnpm format`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:e2e`

Deliverables: a consistent development toolchain with documented commands.
Acceptance gate: a fresh clone can install dependencies and run quality checks without undocumented local configuration.
