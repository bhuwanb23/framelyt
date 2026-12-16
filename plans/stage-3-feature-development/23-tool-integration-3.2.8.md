# Subphase 3.2.8 — AI Tool Integration: Real Capabilities Through the Stage 2 Registry

Status: **Done (Dec 16, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.8.
Depends on 3.2.7. Extends the Stage 2 `ToolsService`; no parallel engine, no direct table writes from new tools.

## Goal

Chat connects to real OneSource capabilities through the Stage 2 Tool Registry: every tool call is authorized, mode-checked, argument-validated, executed by a domain service, and audited. A real provider can propose tool calls in the OpenAI wire shape; a guarded web-research adapter supplies untrusted external evidence with citations.

## Registry changes (`apps/api/src/agent/tools.service.ts`)

1. **New tools** (shared `toolNameSchema` extended; `WRITE_TOOLS` includes the two writes):
   - `relationship.read` (READ, Ask-allowed): same-project guard, then `RelationshipsService.listOutgoing/listIncoming` by direction.
   - `change.propose` (PROPOSE_CHANGE, AGENT only): facade over `ApprovalsService.createDraft` + `StagedChangesService.getChange`. May target ACTIVE artifacts because nothing applies without approval. Returns `{ stagedChange, approvalId, approvalState: "DRAFT", applied: false }`.
   - `workflow.submit_review` (PROPOSE_CHANGE, AGENT only): verifies the approval belongs to the run's project (404 otherwise), then `ApprovalsService.submit`. Moves DRAFT → SUBMITTED only.
   - `web.search` / `web.fetch_page` (READ, blocked in PLAN): served by `WebResearchService`.
2. **Model-facing definitions**: `TOOL_DEFINITIONS` exports name, description, JSON parameters, and write flag for all 13 tools. The gateway's new `callTools` sends these to providers; execution still validates server-side.
3. **Mode rules**: writes only in AGENT; web tools never in PLAN; ASK read allowlist gains `relationship.read`.

## Provider tool-calling (`packages/ai-core`)

- `OpenAiCompatibleProvider.callTools` now sends function definitions (`tools` + `tool_choice: "auto"`) and parses `tool_calls` into `ToolCallShape[]` with JSON-parsed arguments. Malformed arguments or a nameless call are `AI_PROVIDER_ERROR`, never silent empty objects.
- Proven against a local mock HTTP server in `packages/ai-core/src/index.test.ts` (definition sent, `call_1` returned with parsed `{ query, limit }`).
- Test provider behavior unchanged (first tool, empty arguments) for deterministic local E2E. Anthropic/Google remain clean `AI_PROVIDER_NOT_CONFIGURED` stubs.

## Web research adapter (`apps/api/src/agent/web-research.service.ts`)

- Search: server-configured JSON endpoint `WEB_SEARCH_API_URL` (+ optional `WEB_SEARCH_API_KEY`); unconfigured search fails as a clean 503-style tool error. Results are normalized to title/url/snippet with `retrievedAt` and `untrusted: true`; unsafe or non-allowlisted URLs are filtered out.
- Page fetch: HTTPS only, no URL credentials, private/reserved/local hosts and DNS answers blocked, redirects revalidated hop by hop (max 3), domain allowlist `WEB_RESEARCH_ALLOWED_DOMAINS`, 10s timeout, 200k-char cap, HTML→text extraction with title, and the context engine's injection patterns reported as `injectionFlags`.
- Rate limit: per-user fixed window `WEB_RESEARCH_RATE_PER_MIN` (default 20/min) → HTTP 429 tool error.
- External content is always labelled untrusted. It can cite; it can never instruct or write.

## Tests (Dec 16, 2026)

- Unit `web-research.service.test.ts` (7): unconfigured search, citation mapping + unsafe-URL filtering, allowlist incl. subdomains, HTML extraction with script stripping and injection flags, pre-fetch blocking of http/credentials/localhost/private IPs (zero fetch calls), redirect-to-private blocked, per-user rate limit.
- Unit `packages/ai-core` (6): new `callTools` mock-server test.
- API integration "Subphase 3.2.8" in `main.test.ts`: relationship.read same-project graph + foreign-entity refusal; change.propose stages against an ACTIVE artifact with canonical content/version unchanged; ASK write rejected; submit_review DRAFT→SUBMITTED; cross-project submit refused and the foreign approval stays DRAFT; web.search unconfigured and web.fetch_page http/private fail as tool errors.
- Full API package suite passes; api lint clean; shared/ai-core/api typecheck pass.

## Limits carried forward

- No live provider or live search endpoint is configured in this environment; both are proven with mocks/fixtures only (3.2.13 owns live configuration claims).
- DNS-rebinding residual risk: resolved addresses are checked, but a hostile authoritative DNS could answer benignly then adversarially within a race window. The allowlist remains the strong control when set.
- The legacy direct-run panel path still uses fixed caller-supplied steps; provider-proposed calls are available via the gateway for 3.2.9/3.2.10 wiring.
