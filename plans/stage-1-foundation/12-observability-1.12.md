# Phase 1.12: Observability and Error Handling

Goal: make the platform diagnosable from the beginning.

## User text (as sent)

- 1.12.1 Structured logging with Pino: timestamp, log level, service name,
  request ID, error code, duration.
- 1.12.2 Error taxonomy: validation, authentication, authorization, database,
  AI provider, queue, internal.
- 1.12.3 Request tracing: OpenTelemetry instrumentation boundaries.
- 1.12.4 Health monitoring: API process, database connectivity, Redis
  connectivity, worker availability.
- 1.12.5 Development diagnostics endpoint/page showing service status
  without exposing secrets.

Acceptance gate: a failed API request can be traced through logs using its
request ID, and sensitive values are redacted.

## Build decisions (this repo)

- `packages/observability` owns the logger (Pino with redaction), request-ID
  handling, and the tracing boundary (`withSpan` over the OpenTelemetry API;
  no exporter wired yet, so local cost stays near zero).
- Every request gets a request ID (honours incoming `x-request-id`).
  Response carries it back. Logs and error bodies carry it too.
- Error responses keep the current shape and gain `error.category` and
  top-level `requestId`. Categories map from existing exceptions; unknown
  failures stay `INTERNAL` and never leak internals.
- Health: `/health/live` (process), `/health/ready` (process + database),
  `/health/diagnostics` (API, database, Redis reachable or not configured,
  worker mode). No secrets, URLs with credentials, or env values in output.
- Browser diagnostics page is deferred; the endpoint is the Phase 1.12 proof.
  A page can come with the web app later.
