# Subphase 3.2.12 — Conversation Memory: Summarization, Compaction, Retrieval

Status: **Done (Dec 17, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.12.
Depends on 3.2.11. Rule enforced throughout: memory layers sit **below** authoritative Product Brain facts; summaries are explicitly non-authoritative and never override approved entities.

## Storage (migrations `20261217120000_stage3212_memory`, `20261217120500_stage3212_memory_suppressed`)

New `ChatConversationMemory` model (one row per conversation, project-denormalized): `summaryText`, `method` (`provider | extractive`), `coveredFromMessageId`, `coveredThroughMessageId`, `coveredMessageCount`, `tokenEstimate` (chars/4, same estimator as context), timestamps, and a `suppressed` deletion tombstone.

## Layering (`ConversationMemoryService`, wired into `prepareSend` for both buffered and streaming sends)

Per turn, stored history resolves to ordered layers:

1. **Current turn + selected text** (existing context blocks).
2. **Authoritative facts** — project, decisions/entities, artifacts (existing context blocks 1–4, always re-injected).
3. **Conversation summary** — new `CONVERSATION_SUMMARY` context block with an explicit "non-authoritative; approved facts above take precedence" header, placed after authoritative blocks and before verbatim history.
4. **Relevant older turns** — keyword scoring (term overlap over stored message text; explicitly **not** semantic search) re-includes up to 3 older messages verbatim.
5. **Recent window** — last 8 messages verbatim.

Compaction engages only when stored history exceeds recent(8) + minimum-older(4); below that, history is sent verbatim exactly as before. Summaries are built provider-first (`AiGatewayService.generate`, bounded transcript/output); provider failure or empty output degrades to a deterministic extractive summary (first sentence of each user turn), recorded as `method: extractive`. Cached summaries are reused until the covered-through message changes. Per-turn diagnostics (`hasSummary`, `summaryTokens`, `retrievedCount`, `droppedHistoryCount`, `recentCount`) ride on the context summary (`chatContextSummarySchema.memory`).

## Endpoints (member-only via the conversation loader; outsiders 404)

- `GET /conversations/:id/memory` — diagnostics DTO (preview truncated to 600 chars; full text is only ever model-bound).
- `POST /conversations/:id/memory/refresh` — force-recompute from stored messages (all but the recent window; tiny conversations cover all but the last two). Clears suppression. Audited as `chat.memory_refreshed`.
- `DELETE /conversations/:id/memory` — clears the summary and sets the suppression tombstone: subsequent sends run **recent-history-only** (no summary, no retrieved older turns) until an explicit refresh. Audited as `chat.memory_deleted`.

## Web inspector

`CONVERSATION MEMORY` section under CONTEXT INSPECTOR: covered count, token estimate, method, update time, layer explanation, summary preview, Refresh/Delete buttons, and error surface. Loads on conversation open and after each exchange (sequence-guarded); no polling.

## Tests (Dec 17, 2026)

- Unit `conversation-memory.service.test.ts` (5): keyword scoring/ranking, extractive summary shape, provider-success summary, provider-failure extractive fallback.
- API "Subphase 3.2.12": 8-turn Falcon conversation compacts (summary block present), the ACCEPTED `DECISION` entity is still injected as an authoritative `DECISION` source after compaction; memory GET/refresh diagnostics (covered counts grow on refresh); delete → diagnostics empty and next send has no `CONVERSATION_SUMMARY` source; refresh after delete restores; a second project's conversation shows no summary (no cross-project influence); outsider 404 on GET/DELETE memory.
- E2E `conversation-memory.spec.ts`: two UI exchanges show "No summary yet"; Refresh memory creates a summary covering 2 earlier messages; Delete memory returns to "No summary yet".

## Verification (Dec 17, 2026)

Shared/api/web typecheck pass; api lint clean; web lint 0 errors (9 pre-existing warnings); build 15/15.

## Limits carried forward

- Keyword retrieval is lexical term overlap — no embeddings, no semantic-search claim.
- Summaries are regenerated wholesale on coverage change (no incremental merge); provider summaries under the test provider are echoes, so summary _quality_ is proven only at fallback/unit level until live providers (3.2.13).
- Client-supplied stateless history (no conversation id) bypasses memory layering by design.
- `prepareSend` loads up to 1000 stored messages for layering; very long conversations beyond that window summarize only the loaded tail (covered-range fields make this visible, never silent).
