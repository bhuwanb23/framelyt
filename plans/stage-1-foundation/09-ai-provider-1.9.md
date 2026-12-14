# Phase 1.9: AI Provider Foundation

Goal: support many AI models. Product features must not depend on one provider.

## User text (as sent)

- 1.9.1 AI provider interface: contracts for model identification, text generation,
  streaming, structured output, tool calling, usage reporting, error handling.
- 1.9.2 Provider adapters: OpenAI, Anthropic, Google, OpenAI-compatible endpoints.
  Implement one real adapter first. Add others when needed.
- 1.9.3 Model registry: provider, model identifier, supported capabilities,
  context limits, configuration options. Do not hard-code assumed capabilities.
- 1.9.4 AI configuration: API keys, default model, request timeouts, retry policy,
  token budgets, usage logging.
- 1.9.5 Test adapter: deterministic fake provider for automated tests.

Acceptance gate: a provider integration test can complete a text-generation
request when valid credentials are supplied. All standard automated tests pass
without paid AI credentials.
Boundary: agent planning, tool execution, autonomous workflows are Stage 2.

## Build decisions (this repo)

- Code lives in `packages/ai-core` (contracts, registry, adapters, config types).
- One real adapter first: OpenAI-compatible over plain `fetch` (no SDK lock-in).
  It also works for any compatible endpoint. Anthropic and Google adapters are
  registered as prepared-but-not-implemented until a key and need exist; they
  return a clear structured error, never a fake success.
- Model capabilities come from provider/registry data supplied at runtime.
  The registry stores what the provider reports or what config declares.
  Unknown stays unknown.
- Default provider when no AI key is set: the deterministic test adapter.
  Tests never need paid credentials.
- API exposes `GET /ai/models` and `POST /ai/generate` behind the session guard.
  Usage (tokens, model, provider, latency) is returned per call and logged
  without secrets or prompt secrets.
- No agent behaviour in this phase.
