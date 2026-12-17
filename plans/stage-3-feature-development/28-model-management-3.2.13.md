# Subphase 3.2.13 — Model Management: Capability Registry, Compatible Selection, Usage, Fallback

Status: **Done (Dec 17, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.13.
Depends on 3.2.12. Rule enforced throughout: an incompatible or unconfigured selection fails **before any persistence**; cost is never estimated; live providers are never claimed without credentials and a smoke run.

## Capability registry (shared + gateway)

- Shared `ModelInfo` gains `configured` (required) and optional `pricing`; `ModelsResponse` gains `providers: [{id, configured}]`. `ModelCapability` enum extracted with helpers `requiredCapabilityForMode` (ASK→`text`, PLAN→`structured-output`, AGENT→`tool-calling`) and `modelCanServeMode(model, mode, {streaming})`.
- ai-core: `ModelRegistry.providerStatus()` lists every registered provider with configured status (including model-less stubs). Test provider reports all four capabilities + `configured: true`. OpenAI-compatible `listModels` now claims the four capabilities its adapter actually implements (per-model context limits remain `null`/unknown) instead of under-claiming `text` only.
- `GET /ai/models` merges configured status and server pricing onto every model and includes the providers list (anthropic/google honestly `configured: false`).

## Selection validation (`AiGatewayService.assertCompatible`)

Called by chat buffered send, chat streaming start, and agent-run creation (both sync and async paths) **before** conversation/run rows are created. Explicit provider/model selections are checked for: provider exists (`AI_PROVIDER_UNKNOWN`), provider configured (`AI_PROVIDER_NOT_CONFIGURED`), model offered (`AI_MODEL_UNKNOWN`), capability for the mode (+ `streaming` for stream starts) (`AI_MODEL_INCOMPATIBLE`). All are 400s with stable codes surfaced through the exception filter (`code` passthrough added). Known providers skip the live model-list fetch when no specific model was chosen (static capability fast path). Caller-steps agent runs _without_ an explicit selection keep the historical no-model behavior; any explicit selection is mode-validated.

## Usage, cost, persistence

- Every generation response carries `cost: {amount, currency} | null` and optional `fallbackFrom {provider, model, errorCode}`. Cost derives **only** from server pricing `AI_MODEL_PRICING` (JSON map `"provider:model" → {currency, inputPer1MTokens, outputPer1MTokens}`); unpriced pairs report `null` (unknown). Buffered chat persists provider/model/usage/cost/latency/fallback on assistant metadata and returns cost/fallback on the response (idempotent replays preserve them). Structured PLAN streams carry real cost; ASK streams report `null` (usage unmeasured) rather than a fabricated zero. Agent runs persist explicit `provider` (new column) + `model` and expose `provider` on the DTO.
- Buffered provider failures (stable `AI_*` codes) persist the user turn plus a recoverable failed assistant turn (`metadata.failed`, `errorCode`, zeroed usage, `cost: null`), audit `chat.provider_failed`, and rethrow the coded error — history is never corrupted or silently dropped. Streaming failures already persisted partials + `message.failed` (3.2.9) and keep that shape.

## Fallback (`AI_FALLBACK_PROVIDER` / `AI_FALLBACK_MODEL`)

Generation-only (generate / structured / callTools / stream): on provider error **before any result** (for streams: before the first chunk), if the fallback provider is configured, supports the same capability, and differs from the primary, the call retries once on the fallback. Attempts are structured-logged and written as `ai.fallback_used` audit events; responses carry `fallbackFrom`. No retry happens after partial streams or around tool execution (gateway wraps provider calls only, which are side-effect free).

## Panel

Selector values are `provider:model`, synced into the hook on every send (Ask/Plan via chat payload, Agent via run creation). Options incompatible with the current mode are disabled with an explanatory suffix (`(not configured)` / `(needs structured-output)` etc.); the server re-validates regardless. The legacy hardcoded `"test-provider"` run label was removed (explicit selections only; otherwise the server default applies).

## Tests (Dec 17, 2026)

- Gateway unit `ai.service.test.ts` (9): unconfigured/unknown provider+model codes, all-mode acceptance for the test provider, registry configured/provider reporting, pricing math + null-when-unpriced, fallback success (generate + pre-first-chunk stream) with `fallbackFrom`, fallback-absent error surfacing. All offline (test provider + stubs).
- API "Subphase 3.2.13": `/ai/models` registry truth; default send records provider/model/usage with `cost: null`; unconfigured/unknown selections 400 with stable codes and **zero new messages** (ASK, PLAN, and streaming start); explicit compatible selection persists; agent-run creation rejects unconfigured provider pre-creation and accepts+persists explicit test provider/model.
- E2E `chat-models.spec.ts`: models endpoint configured flags via API; panel selector offers the test model; send with selection works.

## Verification (Dec 17, 2026)

Shared/ai-core/api/web typecheck pass; api lint clean; web lint 0 errors (9 pre-existing warnings); build 15/15.

## Limits carried forward

- No live provider is configured in this environment (no keys): OpenAI-compatible behavior remains mock-proven (3.2.8 mock server); Anthropic/Google remain stubs. Live smoke claims are deferred until `.env` credentials exist — the registry reports them unconfigured today, honestly.
- OpenAI-compatible per-model context limits are unknown (`null`); capability claims are adapter-level (methods implemented), not per-model guarantees from the vendor.
- Fallback audit rows carry no workspace (gateway is request-agnostic); the structured `ai.fallback_used` log is the primary record.
- ASK streaming usage/cost remain unmeasured (`null`) until the streaming adapter reports usage (3.2.14/3.2.16 perf work).
