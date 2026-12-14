# Phase 1.1: Repository and Monorepo Foundation (as sent by user)

Goal: create the permanent repository structure for OneSource, accommodating all future product modules without major restructuring.

## 1.1.1 Repository initialization

- Initialize Git repository.
- Configure pnpm workspace.
- Configure Turborepo.
- Create root package configuration.
- Configure TypeScript workspace conventions.
- Establish branch naming rules.
- Create .gitignore.
- Create .editorconfig.
- Configure repository metadata.

## 1.1.2 Directory architecture

```text
onesource/
├── apps/
│   ├── web/
│   ├── api/
│   └── worker/
├── packages/
│   ├── ui/
│   ├── shared/
│   ├── database/
│   ├── config/
│   ├── auth/
│   ├── ai-core/
│   ├── agent-runtime/
│   ├── product-brain/
│   ├── artifact-engine/
│   ├── workflow-engine/
│   ├── event-system/
│   └── observability/
├── infrastructure/
│   ├── docker/
│   └── scripts/
├── tests/
│   ├── e2e/
│   ├── integration/
│   └── fixtures/
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── development/
│   ├── api/
│   └── roadmap/
├── .github/
│   └── workflows/
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── compose.yaml
├── .env.example
└── README.md
```

Packages for later-stage capabilities initially contain only valid package manifests, minimal interfaces, or explicit placeholders. Do not invent implementations merely to fill directories.

## 1.1.3 Package boundaries

- apps/web owns presentation and browser interactions.
- apps/api owns HTTP endpoints and backend composition.
- apps/worker owns asynchronous job execution.
- packages/database owns persistence schemas and access.
- packages/shared owns common contracts.
- packages/ai-core owns model-facing interfaces.
- packages/product-brain will own product knowledge logic.
- packages/agent-runtime will own agent execution.
- packages/artifact-engine will own artifact generation and transformations.

Avoid circular dependencies.

Deliverables: initialized Git repository; valid monorepo; documented package ownership; root scripts for build, lint, test, and type checking.
Acceptance gate: `pnpm install`, `pnpm build`, `pnpm typecheck` — all commands pass.
Completion status at send time: Pending.
