# Stage 3.2 Known Limitations

What Stage 3.2 does not do, honestly. Companion to
`03-final-stage32-check.md` (done/not-done verdict).

## Live services — built and mock-proven, never run live

- **Real model providers**: the OpenAI-compatible provider, capability
  registry, cost pricing (env JSON), and fallback exist and are proven
  against mock HTTP servers (timeouts, bounded retries, 401/500
  handling, malformed JSON). No live vendor endpoint has been called in
  this environment; server `.env` credentials remain the only place
  keys may live.
- **Web search/fetch**: `WebResearchService` adapters with SSRF/allowlist
  guards are unit-tested with fixtures. No live search or page fetch has
  been run through them.
- **Redis/BullMQ durable execution**: not deployed. The worker app runs
  diagnostic jobs only; agent/chat execution is in-process. Startup
  orphan recovery fails stale non-terminal runs loudly instead of
  leaving them stuck, but in-flight generations are lost on restart.
- **Docker / GitHub CI**: no Docker build/run or CI pipeline execution is
  proven by this handoff. The local evidence is pnpm/Turbo + Playwright
  on this machine.

## Retrieval and memory

- **No semantic search.** Retrieval is keyword/context-engine based;
  conversation relevance retrieval is lexical scoring over stored turns
  (3.2.12). Embeddings would be a later feature.
- Conversation summaries are extractive-or-provider text marked
  non-authoritative; approved project facts are always re-injected
  above history so a bad summary cannot override canonical state.

## Runtime bounds

- **Rate limits are per-process in-memory** (chat per-minute window).
  Multi-instance deployments need a shared store. Agent active-run
  limits count database rows and are process-independent.
- **Plan-execution dedupe is check-then-act**: sequential duplicates
  return the original run; two truly simultaneous executes can both
  pass the check first. A DB-level unique guard is future hardening.
- Streaming ASK turns record `cost: null` (streamed usage is not
  measured from providers); buffered and PLAN-stream turns carry cost
  when pricing is configured.
- Provider/tool timeouts and retries are bounded and exclude
  deterministic 4xx (except 429); no live-provider observation backs
  the exact vendor behavior.

## UX scope

- Task candidates from selected text are line-split drafts, not AI
  decomposition. Suggestions are deterministic rules, not learned
  ranking.
- Artifact preview is plain-text read-only; rich rendering/editing
  stays in the editor.
- Save-to-workspace buttons are visible to viewers; the server refuses
  with 403 (the panel does not hide actions by role).
- Accessibility evidence is the axe gate (no critical/serious in page,
  palette, and panel) plus keyboard-only flows. No WCAG certification
  claim.

## Explicit non-goals (unchanged)

No autonomous multi-agent teams, research-monitoring agents, complete
Document Studio, AI Canvas, specialized roadmap generation, agent
marketplace, complex workflow automation, production code execution, or
unrestricted browser automation.
