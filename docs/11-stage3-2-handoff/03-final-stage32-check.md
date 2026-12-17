# Stage 3.2 Final Check — Done / Not Done

Verdict against the Stage 3.2 completion gates (subphases 3.2.7–3.2.16
of the completion plan, on top of 3.2.1–3.2.6). Evidence: API tests in
`apps/api/src/main.test.ts` (`it("Subphase 3.2.x: …")` blocks), unit
specs beside services, E2E specs in `tests/e2e/`, and the 3.2.16
regression run recorded in `01-integration-validation.md`.

## Done and proven locally (test provider + mocks/fixtures)

| Gate                                                                                           | Evidence                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.2.7 Context inspection, token visibility, cross-project leakage                              | `POST /chat/context-preview`, inspector UI, droppedRefs tests                                                                                                                                                                             |
| 3.2.8 Tool registry expansion, real mocked tool-calling, untrusted web adapter                 | `TOOL_DEFINITIONS`, SSRF-guarded `WebResearchService` unit tests                                                                                                                                                                          |
| 3.2.9 Streaming, replay, cancellation, idempotent reconnect                                    | `ChatStreamEvent` SSE start/replay/cancel, orphan sweep, E2E                                                                                                                                                                              |
| 3.2.10 Workspace operations as DRAFT proposals with provenance                                 | Six AGENT-only write tools via domain services                                                                                                                                                                                            |
| 3.2.11 Approval diff review, bulk review, history, stale versions                              | Approval card + panel bulk review, history endpoint, E2E                                                                                                                                                                                  |
| 3.2.12 Conversation memory (summary/compaction/retrieval/controls)                             | Memory service + endpoints + inspector section, unit + E2E                                                                                                                                                                                |
| 3.2.13 Model registry, compatible selection, usage/fallback/errors                             | Coded 400s with zero side effects, persisted selection/cost                                                                                                                                                                               |
| 3.2.14 Adversarial security/reliability matrix                                                 | Injection, isolation, authz, invalid args, limits, duplicates, recovery, redaction, rate limits — consistent state after failures                                                                                                         |
| 3.2.15 Advanced chat UX (inline actions, activity cards, preview, save-to-workspace, keyboard) | Keyboard-only Ask→Plan→approve→Agent E2E + panel axe clean                                                                                                                                                                                |
| 3.2.16 CRM end-to-end journey + perf harness + full regression                                 | Deterministic CRM fixture journey (Ask→Plan→approve/execute→remove email automation→diff→approve→brain/audit verified); perf p95s recorded in `performance-report.md`; typecheck/lint/tests/build/E2E/fresh-DB/secret-scan run 2026-12-17 |

## Not done / not proven (honest)

- **Live provider runs** (OpenAI-compatible path is mock-proven only;
  no vendor endpoint called, no credentials present).
- **Live web search/fetch** through `WebResearchService` (fixtures only).
- **Redis/BullMQ durable execution** (in-process execution + startup
  orphan recovery instead; worker runs diagnostic jobs only).
- **Docker deployment run and GitHub CI run** (not executed here).
- **Semantic/embedding retrieval** (keyword/context-engine only —
  explicitly out of scope).
- **Multi-instance rate limiting** (per-process in-memory windows) and
  the simultaneous plan-execute race guard (check-then-act dedupe).
- **Streaming token cost measurement** for ASK turns (recorded as null).
- **WCAG certification** (axe gate + keyboard flows only).

## Bottom line

Stage 3.2's functional scope is complete and locally proven end to end:
grounded Ask, Plan Mode, approved-plan Agent runs, draft-only workspace
operations, human approval with diffs, streaming with replay/cancel,
conversation memory, model management, security hardening, and the
advanced panel UX — with the deterministic CRM journey passing and all
local performance targets met in the recorded run. Everything in the
"not proven" list requires credentials/infrastructure that this
environment does not have; the code paths for live providers and web
research exist and are contract-tested against mocks.
