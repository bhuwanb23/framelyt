# Stage 3.2.16 — End-to-End Validation (Implementation Plan)

Status: Implemented against the plan in §2. Tracker:
`docs/07-development-plan/03-progress-tracker.md` (3.2.16 row).
Handoff: `docs/11-stage3-2-handoff/` (validation, limitations, final
check, performance report).

## 1. Verdict on the written plan

- **Sound**: a deterministic CRM fixture + scripted journey is the
  right closing gate, and every step maps to mechanisms shipped in
  3.2.1–3.2.15. The plan was executable as written at API level; the
  UI paths are covered by the per-subphase E2E specs (incl.
  advanced-chat-ux keyboard journey).
- **Correction**: "verify retrieved research" — `knowledge.search`
  returns fixture evidence in results; asserted via result content.
  "Product Brain synchronized" — asserted as: brain entities intact/
  readable after apply + artifact version advanced + approval/audit
  history complete (there is no separate sync process to observe).

## 2. Requirements (from the plan)

Deterministic CRM fixture (workspace, project, research sources,
customer-problem entities, decisions, draft strategy artifact named for
email automation); automated journey Ask → Plan → approve/execute →
"remove email automation" → diff → approve, verifying created
artifacts, linked evidence, versions, Product Brain state, and audit;
performance harness (TTFT, retrieval, context build, tool dispatch,
cancel ack, run time, tokens, failure counts) reported as p95 vs
targets, labelled local test measurements; full regression (typecheck,
lint, tests, build, full E2E, fresh-DB migration, secret scan); final
handoff docs + tracker/architecture/limitations updates + honest
done/not-done vs the Stage 3.2 definition of done. Live
Redis/Docker/CI/provider/search documented as not proven unless run.

## 3. Implemented

### 3.1 CRM journey (API test "Subphase 3.2.16")

Fixture and five-step journey as recorded in
`docs/11-stage3-2-handoff/01-integration-validation.md`: grounded Ask
(low uncertainty + fixture sources; unsupported ask → high), structured
Plan edited into a deterministic executable plan, approve+execute
creating the DRAFT requirement (with source link to the fixture
interview) and DRAFT differentiated strategy, `change.propose` staging
the email-automation removal diff (nothing applied), then
submit+approve applying it (artifact v2, history
created→staged→submitted→applied, brain intact, audit preserved).

### 3.2 Performance harness

Same test, second half: timed probes for buffered chat, conversation
retrieval (×15), context preview (×15), stream startup, 1-step tool
dispatch, SSE time-to-first-token (real loopback socket), and cancel
ack, plus context token sample and 5xx failure count. Writes
`test-results/perf-3.2.16.json`; p95s reported (not asserted) against
targets — all met in the recorded run (chat 42 ms, retrieval 5 ms,
stream startup 136 ms, context 24 ms, dispatch 174 ms, TTFT 221 ms,
cancel 12 ms; tokens 333; failures 0). Only sanity ceilings are
asserted so the suite stays stable on slow hardware. The test carries
an explicit 120 s timeout (journey + ~50 probes exceed the 5 s default
under parallel load).

## 4. Regression run (2026-12-17)

Typecheck 21/21, lint 15/15 (web baseline 9 warnings), turbo tests
30/30 (API 60 tests), build 15/15, fresh-DB migrate deploy (21
migrations, tables + insert smoke), secret scan (only fake test
strings). Full parallel E2E hit environment timeouts (14 failures, all
load-related) and exposed one real regression — chat-history button
accessible name — fixed by restructuring the button (meta line moved
out, `aria-label` restored; axe-clean). Every spec then passed
serially: all 27 E2E tests green. Details in the handoff validation doc.

## 5. Remaining limits (honest)

Live provider/search, Redis/BullMQ, Docker, and GitHub CI remain not
proven (no credentials/infrastructure in this environment); parallel
full-suite E2E on this shared machine times out under load (serial
runs pass); perf numbers are local test-provider measurements, not
production results. Full list in
`docs/11-stage3-2-handoff/02-known-limitations.md`.
