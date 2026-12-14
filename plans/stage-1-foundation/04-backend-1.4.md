# Phase 1.4: Backend Foundation (as sent by user)

Goal: establish a modular NestJS backend.

## 1.4.1 API bootstrap

- NestJS application.
- API prefix `/api/v1`.
- Environment configuration.
- Request validation.
- Global exception handling.
- OpenAPI documentation.

## 1.4.2 Module architecture

```text
AppModule
├── ConfigModule
├── HealthModule
├── AuthModule
├── UsersModule
├── WorkspacesModule
├── ProjectsModule
├── AiModule
└── JobsModule
```

During Stage 1, most business modules expose only minimal contracts or scaffolding.

## 1.4.3 API conventions

Standardize: request DTOs; response DTOs; error codes; pagination; filtering; resource identifiers; API versioning; validation failures.

## 1.4.4 Health endpoints

- `GET /api/v1/health/live` — liveness: process is running.
- `GET /api/v1/health/ready` — readiness: critical dependencies are available.

Acceptance gate: the API starts, validates requests, returns consistent errors, and exposes working health endpoints.
