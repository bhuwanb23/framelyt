# OneSource PM: Stage 1, Complete Project Foundation Plan (as sent by user)

Project: OneSource PM — AI-Native Product Development IDE.
Strategy: Foundation First → Core Platform → Feature-by-Feature Development → Continuous Integration.
Current Stage: Stage 1, Project Foundation. Status: Not Started (at send time). Next Stage: Stage 2, Core Platform Layers.
Approach: production-oriented platform from the beginning, without prematurely implementing later-stage features. Stage 1 establishes infrastructure and contracts. Stage 2 implements Product Brain, agent runtime, artifact system, and other core capabilities.

## 1. Stage 1 Objectives

By the end of Stage 1, a working OneSource application with: properly structured monorepo; frontend and backend applications; PostgreSQL database; database migrations; authentication infrastructure; shared packages and type contracts; AI provider integration foundation; background job infrastructure; secure configuration management; logging and error handling; Docker-based local environment; automated testing; CI/CD pipelines; basic IDE workspace shell; development documentation.

## 2. Final acceptance target

A developer clones the repository, configures local secrets, and runs `docker compose up --build`. The browser displays the OneSource workspace shell. API, database, and worker are healthy. No production AI functionality required yet.

## 3. Recommended Technology Stack (defaults; pin compatible versions during implementation, record in lockfile)

| Component      | Technology                   | Purpose                        |
| -------------- | ---------------------------- | ------------------------------ |
| Monorepo       | pnpm + Turborepo             | Workspace and build management |
| Frontend       | Next.js + React + TypeScript | IDE interface                  |
| Styling        | Tailwind CSS                 | UI styling                     |
| Components     | shadcn/ui                    | Reusable interface components  |
| Backend        | NestJS                       | Modular backend API            |
| API contracts  | OpenAPI + Zod                | Validated service interfaces   |
| Database       | PostgreSQL                   | Primary persistent storage     |
| ORM            | Prisma                       | Schema and migrations          |
| Vector search  | pgvector                     | Future semantic retrieval      |
| Cache/queue    | Redis + BullMQ               | Background jobs                |
| Authentication | Better Auth                  | Identity foundation            |
| AI SDK         | Vercel AI SDK                | Model integration abstraction  |
| Agent runtime  | Custom tool execution layer  | Future AI agents               |
| Validation     | Zod                          | Runtime schema validation      |
| Unit tests     | Vitest                       | Business logic tests           |
| API tests      | Supertest                    | HTTP integration tests         |
| E2E tests      | Playwright                   | Browser workflows              |
| Logging        | Pino                         | Structured logs                |
| Observability  | OpenTelemetry                | Tracing foundation             |
| Containers     | Docker Compose               | Local development              |
| CI/CD          | GitHub Actions               | Automated validation           |

Architecture: modular monolith with a separate background worker. One frontend, one backend, one worker, shared packages, one PostgreSQL database. No microservices or Kubernetes in Stage 1.

## 4. Stage 1 subphases (16)

| #    | Name                               | Primary outcome                    |
| ---- | ---------------------------------- | ---------------------------------- |
| 1.1  | Repository and Monorepo Foundation | Working project structure          |
| 1.2  | Development Toolchain              | Consistent development environment |
| 1.3  | Frontend Foundation                | Running Next.js application        |
| 1.4  | Backend Foundation                 | Running NestJS API                 |
| 1.5  | Database Foundation                | PostgreSQL and Prisma configured   |
| 1.6  | Shared Packages and Contracts      | Type-safe shared interfaces        |
| 1.7  | Authentication Foundation          | Secure identity infrastructure     |
| 1.8  | Workspace Shell                    | Basic Cursor-like interface        |
| 1.9  | AI Provider Foundation             | Configurable model gateway         |
| 1.10 | Background Worker Foundation       | Reliable job infrastructure        |
| 1.11 | Configuration and Security         | Environment and secret management  |
| 1.12 | Observability and Error Handling   | Logs, errors, health checks        |
| 1.13 | Testing Infrastructure             | Automated testing foundation       |
| 1.14 | Docker Development Environment     | One-command local startup          |
| 1.15 | CI/CD Foundation                   | Automated quality checks           |
| 1.16 | Integration Validation and Handoff | Verified Stage 1 completion        |

Detail files sent so far: 1.1, 1.2, 1.3, 1.4 only. Phases 1.5–1.16 detail not yet sent by user.
