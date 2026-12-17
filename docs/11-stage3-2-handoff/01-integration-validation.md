# Stage 3.2 Integration Validation (3.2.16)

Recorded 2026-12-17 on the development machine (Windows, shared/slow at
times). All commands run from the repo root unless noted.

## Deterministic CRM journey (API test "Subphase 3.2.16")

Fixture: workspace + project "StudyLoop CRM"; SOURCE interview entity;
two OPPORTUNITY customer problems; INSIGHT; ACCEPTED DECISION ("core
pipeline first"); existing REQUIREMENT; DRAFT strategy artifact
"CRM MVP strategy: email automation wedge" (v1).

1. **Ask** "What customer problems have been identified?" → uncertainty
   `low`, sources include the email-setup problem; unsupported pricing
   question → uncertainty `high`.
2. **Plan** a differentiated CRM MVP → structured steps (objectives,
   dependencies, required tools, expected outputs, risks, effort);
   plan edited via PATCH into a deterministic executable plan
   (knowledge.search → product_entity.search → requirement.propose with
   linked interview source → research_summary.create_draft).
3. **Approve + execute** → AGENT run COMPLETED with TOOL_RESULT events;
   DRAFT requirement "Guided email setup during onboarding" created
   **with a source reference to the fixture interview**; DRAFT strategy
   document "CRM MVP strategy: differentiated core" created; research
   retrieved (email-setup evidence in results).
4. **Remove email automation** → AGENT run stages `change.propose`
   (applied: false); proposal DRAFT with before/after diff (removed
   "activation wedge" line); canonical artifact still v1.
5. **Approve change** → submit + approve → APPLIED; artifact v2 without
   the wedge line; approval history contains `approval.created`,
   `change.staged`, `approval.submitted`, `approval.applied`; Product
   Brain entities intact; workspace audit contains
   `chat.agent.run_started` and `approval.applied`.

## Performance harness

See `performance-report.md`. All seven measured p95s met their targets
in the recorded local run; 0 failures (5xx) across harness calls.

## Full regression matrix (2026-12-17)

| Check                          | Result                                                                                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck` (turbo)       | 21/21 tasks pass                                                                                                                                                                                                                                  |
| `pnpm lint` (turbo)            | 15/15 pass (web: 0 errors, 9 pre-existing warnings)                                                                                                                                                                                               |
| `pnpm test` (turbo unit + API) | 30/30 tasks pass (API suite: 60 tests incl. 3.2.7–3.2.16 blocks)                                                                                                                                                                                  |
| `pnpm build`                   | 15/15 tasks pass                                                                                                                                                                                                                                  |
| Fresh-DB migration             | `prisma migrate deploy` on an empty `fresh-check.db`: all 21 migrations apply; required tables present (`approval_requests`, `chat_stream_events`, `chat_conversation_memories`, `agent_runs`, …); insert smoke passes. Temp DB deleted after.    |
| Secret scan                    | `rg` for key patterns (`sk-…`, `AKIA…`, private keys) across the repo (excluding node_modules/dist/dbs): only two fake test strings (`sk-live-FAKESECRET…` in the 3.2.14 test, `sk-test-value…` in config tests). Only `.env.example` is tracked. |
| Full E2E (`playwright test`)   | See note below.                                                                                                                                                                                                                                   |

### E2E note (honest)

The single full-parallel E2E run (27 tests, 14 files) reported 14
failures, all timeouts/"element not found" under parallel load on this
shared machine (files hitting the 5-minute slow-file mark) — plus one
real regression found by the reruns: the chat-history open button lost
its accessible name when its `aria-label` was removed for axe
label-content-name-mismatch. Fixed by moving the meta line out of the
button and restoring `aria-label="Open chat …"` (passes axe and the
spec locator).

Every failed spec was then rerun serially (`--workers=1`) and passed:
advanced-chat-ux, ask-mode, chat-interface, approval-review, assistant,
chat-models, streaming, workspace-ops, accessibility (4), status-center,
integration, and smoke (incl. the three tests flaky in the batch:
artifact editor, session restore, anonymous route). Final state: **all
27 E2E tests pass** (serially verified 2026-12-17); the parallel
full-run timeouts are an environment limitation of this machine, not
product failures. Re-running the whole suite in one parallel invocation
on a quiet machine is recommended before release.

## Not proven by this validation

Live provider/search runs, Redis/BullMQ, Docker, GitHub CI — see
`02-known-limitations.md` and `03-final-stage32-check.md`.
