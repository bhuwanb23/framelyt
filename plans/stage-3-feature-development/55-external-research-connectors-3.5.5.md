# Stage 3.5.5 — External Research Connectors (Implementation Plan)

Status: Implemented against §"Subphase 3.5.5" of `docs/plans/stage_3.5.md`
(subphase 3.5.5). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one honest constraint: no licensed search, news, or repository
provider credential exists on this machine. The plan lets provider choice
depend on verified pricing, coverage, licensing, rate limits, and retrieval
quality. So 3.5.5 builds one connector registry over the existing guarded
adapters (configured JSON search endpoint and guarded page fetch from
3.2.8), declares every connector category with truthful capabilities and
configuration status, and keeps unconfigured categories clearly marked.
No provider-specific adapters (Brave/Tavily/Firecrawl/Exa/Crossref/
Semantic Scholar) are faked; the registry entry points are ready for them.

## 2. Requirements

Connector categories (web search, web fetch, news, official websites,
documentation, research repositories, user uploads), connector interface
with explicit capabilities, provider adapters, credential management, rate
limiting, retry policies, source metadata, error normalization, request
logging, health checks. Gate: discover and retrieve public sources through
authorized connectors without exposing credentials.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `researchConnectorKindSchema` (7 categories), `researchConnectorInfoSchema`
  (id, label, kind, capabilities {search, fetch}, configured, status,
  `requires` env var names only, rateLimitPerMin),
  `researchConnectorHealthSchema`, search/fetch request schemas.
- **API** (`apps/api/src/research/research-connectors.service.ts`, exported
  from `ResearchModule`; `WebResearchService` exported from `AgentModule`):
  - Registry descriptors: `web-search` (configured endpoint, search only),
    `web-fetch` (guarded public HTTPS page fetch, always available),
    `user-upload` (manual source capture; always available), `news-search`
    and `research-repositories` (declared, not configured — no adapter),
    `official-websites` and `documentation` (fetch via the guarded
    web-fetch connector).
  - Credential management: env values read server-side only. Responses and
    logs carry env var NAMES and status, never values or endpoint URLs.
  - Rate limiting: reuses the per-user fixed-window limiter in
    `WebResearchService` (`WEB_RESEARCH_RATE_PER_MIN`, default 20).
  - Retry policy: one extra attempt on transient upstream failures (502
    class) only; 4xx/rate-limit/config errors never retry.
  - Error normalization: coded `ConnectorError` body. Codes are
    `CONNECTOR_NOT_CONFIGURED` (503),
    `CONNECTOR_RATE_LIMITED` (429), `CONNECTOR_BLOCKED_URL` (400),
    `CONNECTOR_NOT_FOUND` (404), `CONNECTOR_UNAVAILABLE` (502),
    `CONNECTOR_FAILED` (502). Raw upstream text is never passed through.
  - Request logging: logger rows with connector id, action, outcome,
    duration, attempts, counts only (no query text, no credentials).
  - Health check: `GET /research/connectors/health` returns `checkedAt` and
    each connector's configured/ready state.
  - Routes (auth required, 401 anonymous): `GET /research/connectors`,
    `GET /research/connectors/health`,
    `POST /research/connectors/:connectorId/search`,
    `POST /research/connectors/:connectorId/fetch`. Connector routes are
    declared before `research/:id` so literal paths win.
  - Fetch output stays untrusted (flagged `untrusted`, injection flags
    preserved).
- **Web** (`research-workspace.tsx`): Execution Activity shows an
  "External connectors" list with each connector's label and
  ready / not configured state (loaded from the API).

## 4. Verification

- Unit suite `apps/api/src/research/research-connectors.service.test.ts`
  (5 tests, fake WebResearchService, no network): capability/configuration
  truth and no credential leak; 503 not configured; transient retry then
  success (attempts = 2); blocked URL 400, rate limit 429, unsupported
  operation 404; guarded fetch returns untrusted content with injection
  flags; health shape.
- API `Subphase 3.5.5` test: anonymous 401; connector list capabilities and
  not-configured status; health; search without endpoint → 503
  `CONNECTOR_NOT_CONFIGURED`; unsupported search on web-fetch → 404
  `CONNECTOR_NOT_FOUND`; fetch of `https://127.0.0.1/...` → 400
  `CONNECTOR_BLOCKED_URL`; setting env flips web-search to ready and
  neither the key nor the endpoint URL appears in the response.
- E2E research workspace shows connector status.
- `pnpm` typecheck/lint/build checks pass for changed packages.

## 5. Remaining limits

- No real licensed provider adapter is live (Brave/Tavily/Firecrawl/Exa/
  Crossref/Semantic Scholar remain future adapters; news and repository
  connectors are declared but not configured).
- No multipart upload route; user uploads are manual source entries (full
  acquisition pipeline and indexing are 3.5.6).
- Connector search/fetch are available by API; wiring them into autonomous
  agent runs arrives with 3.5.8.
- Health checks report configuration status only (no live upstream probe
  to avoid paid/unexpected calls).
