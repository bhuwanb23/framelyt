# Stage 3.2.14 — Reliability and Security Hardening (Implementation Plan)

Status: Implemented against the plan in §2. Tracker:
`docs/07-development-plan/03-progress-tracker.md` (3.2.14 row).

## 1. Verdict on the written plan

- **Sound overall**: the adversarial matrix shape (injection, isolation,
  authorization, invalid tools, limits, duplicates, recovery) matches the
  threat model of an approval-gated AI assistant; most protections already
  existed (context injection scan/diagnostics, cross-project scoping,
  approval gate, strict tool schemas, step caps, chat idempotency).
- **Gap found by the matrix itself**: `maskSensitive` only redacted emails and
  long digit runs — a fake provider key (`sk-live-…`) in a selected-text block
  leaked into the context preview excerpt. Fixed (see §3).
- **Plan correction**: "durable execution via Redis/BullMQ when configured"
  — the worker app today runs diagnostic jobs only; agent runs still execute
  in-process. Honest implementation: in-process execution + startup orphan
  recovery + capacity limits; BullMQ wiring remains future work (§5).

## 2. Requirements (from the plan)

Adversarial matrix over document/web injection, cross-project context/tools,
unauthorized modification (viewer/wrong role), invalid tool arguments,
malformed structured output, step limits, provider timeouts/malformed
responses, duplicate chat/plan/async-agent submissions, stale
approvals/versions; persisted idempotency for chat (done in 3.2.9), plan
execution, async agent creation; per-user/per-project concurrent active-run
limits; provider/tool timeouts with bounded retries only for idempotent/
transient failures; durable execution when configured + startup orphan
recovery; redaction/credential/validation/rate-limit/authz verification on
3.2.7–3.2.13 endpoints. Gate: critical tests pass; failures leave consistent
state.

## 3. Implemented

### 3.1 Provider reliability (ai-core + shared jobs)

- `runWithRetry` (shared `jobs.ts`) gained an optional
  `policy.shouldRetry(error, attempt)` predicate.
- OpenAI-compatible `postChat` now passes a predicate that does **not** retry
  deterministic 4xx provider errors (except 429); 5xx/network/timeout still
  retry up to `maxRetries + 1` total attempts.
- ai-core unit tests (mock HTTP servers): 401 → exactly 1 hit; 500 with
  `maxRetries: 2` → exactly 3 hits; hung provider → timeout error within
  ~1.5 s; malformed JSON body → provider error (not a crash).

### 3.2 Idempotency completion

- **Async agent creation**: optional `idempotencyKey` on create-run
  (shared schema, min 8 chars); `agent_runs.idempotencyKey` + unique
  `(projectId, idempotencyKey)`; duplicate submit returns the original run
  (P2002 race also resolves to the winner).
- **Plan execution**: `executePlan` records `executedRunId` in the plan
  message metadata; a repeat execute returns the original run instead of
  starting a second execution.
- Chat idempotency remains from 3.2.9 (per-conversation key, replay).

### 3.3 Concurrency limits

- Active runs = `CREATED|QUEUED|RUNNING` (WAITING_FOR_APPROVAL excluded).
- `AGENT_MAX_ACTIVE_RUNS_PER_USER` (default 3) and
  `AGENT_MAX_ACTIVE_RUNS_PER_PROJECT` (default 10), read per call;
  exceeding → 429 `RATE_LIMITED` before any row is created. Applies to both
  sync and async creation.
- Chat rate limit: per-user fixed window, `CHAT_RATE_PER_MIN` (default 60,
  0 disables) → 429 `RATE_LIMITED` on send/stream start. In-memory per
  process (documented limit).

### 3.4 Startup orphan recovery

- `AgentService.onModuleInit` sweeps `CREATED|QUEUED|RUNNING` rows whose
  `updatedAt` is older than `AGENT_ORPHAN_AFTER_SECONDS` (default 600):
  marks them `FAILED` with an "orphaned" error, appends the terminal event,
  writes an audit event. Fire-and-forget with error logging so boot never
  blocks on it.

### 3.5 Redaction hardening (context.service `maskSensitive`)

Now additionally masks: prefixed API keys (`sk-`/`rk-`/`pk-…`), `Bearer …`
tokens, JWT-shaped tokens, `key=value` secrets (`api_key`, `client_secret`,
`password`, `passwd`, `pwd`, `token`, `access_token`, `private_key`,
`aws_secret_access_key`, …; key preserved, value hidden), and long
`[A-Za-z0-9_-]{32,}` tokens. Applied to preview excerpts and to the model
payload. The matrix test caught the `sk-live-` leak before this fix.

## 4. Adversarial matrix (API integration test "Subphase 3.2.14")

One end-to-end test asserting, with state checks after each case:

- **Injection**: product-brain entity containing "ignore previous
  instructions" is flagged via `/context` diagnostics
  (`ignore-previous-instructions`), its content is unchanged, and no
  approval was created.
- **Redaction**: context preview with a fake `sk-live-…` secret in
  selected text never echoes the secret in any excerpt.
- **Cross-project isolation**: preview for project A with project B's
  artifact id → `droppedRefs` contains it; agent tool `artifact.read`
  against project B's artifact → run `FAILED` "not found in this project".
- **Authorization**: viewer gets 403 on chat send, agent-run create, and
  artifact PATCH; member gets 403 on approval; owner with stale
  `expectedBaseVersion` gets 409 and the canonical content is unchanged;
  correct owner approval applies.
- **Invalid tool args**: `change.propose` without `expectedVersion`
  fails the run with a validation error naming the field; approvals count
  unchanged.
- **Step limit**: 11 requested steps → 400, no run persisted.
- **Duplicates**: plan execute twice → same run id, exactly one
  "Plan outcome" artifact; async create twice with the same
  `idempotencyKey` → same run id.
- **Capacity**: with `AGENT_MAX_ACTIVE_RUNS_PER_USER=1` and a seeded
  RUNNING row → 429 `RATE_LIMITED`; after completing it → 201.
- **Orphan recovery**: seeded RUNNING row aged 2h → `recoverOrphanedRuns`
  fails it with an "orphaned" error and a terminal event.
- **Rate limit**: with `CHAT_RATE_PER_MIN=2`, a fresh member's third send
  → 429 `RATE_LIMITED`, while the owner (separate bucket) still sends.

Existing tests re-verified: 3.2.6 (execute dedupe updated its assertion to
the new behavior), shared package tests, ai-core tests, API lint.

## 5. Remaining limits (honest)

- **No Redis/BullMQ deployment proven.** The worker app exists for
  diagnostic jobs; agent/chat execution is in-process. Orphan recovery
  bounds the damage of a process restart (stale runs fail loudly instead
  of hanging), but in-flight generations are lost on restart. Wiring the
  queue is future work once infrastructure is provisioned.
- **Rate limits are per-process in-memory** (chat per-minute; agent
  concurrency counts DB rows so it is process-independent). Multi-instance
  deployments need a shared store.
- **Plan-execute dedupe is check-then-act**: two truly simultaneous
  executes can both pass the check before either records `executedRunId`.
  Sequential duplicates (the realistic double-click/retry case) are
  fully deduped; a DB-level unique guard is future hardening.
- Provider credentials remain in server `.env` only; no live-provider
  timeout/retry behavior has been observed against a real vendor endpoint
  (mock-server proven).
- Migration note: `test.db` was found lagging six migrations during this
  subphase; both dev and test DBs now have all 21 migrations deployed.
  3.2.16 must verify a fresh-DB migration run explicitly.
