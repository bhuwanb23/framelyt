# 180 — Validation & Refactor Sweep: mega-file splits (S2–S4) + final validation (S5)

Follows doc 179 (S0 startup fix, S0b schema parity, S1 validation matrix,
S1b endpoint smoke). This doc closes the sweep: S2 test split, S3 web splits,
S4 service/package splits, S5 final validation. All changes are
behavior-preserving refactors — no public surface changed (barrels re-export
the same names; Nest providers unchanged).

## S2 — `main.test.ts` split (18,005 lines, 106 its → 13 files)

The file was perfectly mechanical: contiguous `it` blocks, no describe-level
helpers, 103 its sharing one cookie. Split per domain behind a shared harness
`apps/api/src/main-test-helpers.ts` (env defaults, dynamic imports,
pre-registered cookie user in `bootMainTestApp()`, raised rate limits in
`beforeAll`):

| File                          | its |
| ----------------------------- | --- |
| `main.test.ts`                | 4   |
| `main.phase2.test.ts`         | 13  |
| `main.stage2.test.ts`         | 7   |
| `main.subphase-3.2a.test.ts`  | 7   |
| `main.subphase-3.2b.test.ts`  | 6   |
| `main.subphase-3.4a.test.ts`  | 6   |
| `main.subphase-3.4b.test.ts`  | 13  |
| `main.subphase-3.5a.test.ts`  | 6   |
| `main.subphase-3.5b.test.ts`  | 7   |
| `main.subphase-3.10a.test.ts` | 15  |
| `main.subphase-3.10b.test.ts` | 6   |
| `main.graph-a.test.ts`        | 8   |
| `main.graph-b.test.ts`        | 8   |

Incident: the first parser missed `}, 30000);` / `}, 120_000);` closings and
union blocks overwrote `main.test.ts`. Recovered by re-parsing concatenated
siblings, dedupe by unique title (first occurrence), span-based extraction
with substring verification. All 13 files green solo; harness `beforeAll`
timeouts raised to 180s (one 60s hook timeout under load in 3.4b).

## S3a — `graph-explorer.tsx` split (2,727 → ~1,777 lines)

Extracted behind props (state stays in the explorer):
`graph-canvas.tsx`, `graph-panel-trace.tsx`, `graph-panel-history.tsx`,
`graph-panel-compare.tsx` (also exports `GraphStateKind`),
`graph-panel-scenario.tsx`, `graph-panel-analyze.tsx`,
`graph-panel-proposals.tsx` (exports `GraphProposalAction`),
`graph-panel-assistant.tsx`, `graph-inspector.tsx` — all under
`apps/web/src/components/ide/graph/`. Web build green per chunk.

## S3b — web megas (partial by design, honestly)

- `execution-studio.tsx`: extracted `TaskEditorPanel` (~1,131 lines) →
  `apps/web/src/components/ide/tasks/task-editor-panel.tsx`. Internal sections
  NOT extracted: no view ternaries, one scroll sharing board/agent state,
  `renderCard` only 28 lines. The orchestrator remains large by design.
- `document-editor.tsx`: module helpers (lines 89–201: style/tint/block
  utilities) → `document-editor-helpers.ts`. Main JSX not extracted.
- `research-workspace.tsx` (single ~3,080-line component, no testids, no E2E
  spec): extracted Research Agent aside → `research-agent-panel.tsx`.
  The remaining single-component body stays; splitting further without tests
  would be unverifiable churn.

## S4 — service/package splits

- `packages/shared/src/tasks.ts` (2,842 lines) split by contiguous ranges
  behind the barrel (public surface unchanged; `@onesource/shared` build green):
  `tasks-core.ts`, `tasks-breakdown.ts`, `tasks-graph.ts`,
  `tasks-assignment.ts`, `tasks-sprints.ts`, `tasks-agent.ts`,
  `tasks-progress.ts`, `tasks-transfer.ts`.
- `packages/ai-core/src/index.ts` split behind barrel: `types.ts`, `text.ts`,
  `test-provider.ts`, `openai-provider.ts`, `stub-provider.ts`, `registry.ts`.
  Build green.
- `apps/api/src/tasks/tasks.service.ts` (3,144 lines, 90 methods) split into
  an inheritance chain (state/helpers in `TasksServiceBase`, then
  lifecycle → hierarchy → sprints → insights → operations), leaf `TasksService`
  (~136 lines) in `tasks.service.ts` as the only Nest provider, with explicit
  `@Inject` pass-through constructors. Shared upward-called methods
  (`notifyUsers`, DTO converters) moved down into the base; visibility widened
  `private`→`protected` where the chain needs it. API build green; tasks
  suites green solo (phase2 13, stage2 7, 3.5a 6, 3.5b 7).
- `apps/api/src/chat/chat.service.ts`: module helpers extracted →
  `apps/api/src/chat/mapping.ts` (135 lines: row types, `MESSAGE_SELECT`,
  `PLAN_SYSTEM_PROMPT`, `providerErrorCode`, `uncertaintyOf`, DTO converters).
  The `ChatService` class itself (~1,842 lines) stays intact — it is one
  cohesive class; splitting methods further was judged churn without a seam.
  Chat suites green solo (stage2 7, subphase-3.2a 7).

## S5 — final validation (2026-12-24/25)

- Builds: `@onesource/shared`, `@onesource/ai-core`, `@onesource/api`,
  `@onesource/web` — all green.
- Unit `graph-contracts`: **81/81**.
- API suite vs `test.db`: the 13 `main.*` files solo (4+13+7+7+6+6+13+6+7+15+6+8+8
  = **106**) + rest parallel, 24 files **225** → total **412**, matching the
  pre-sweep Wave H baseline exactly.
- Endpoint smoke rerun against final dist: **45/45 PASS**, zero 500s.
- Cold E2E batch (msedge, serial): 4 passed (canvas-ide, document-editor,
  execution-studio ×2). `impact-graph` **failed in-batch**: after
  breadcrumb-back, the DECISION node click timed out as "element is not
  visible" for the full 10 min (DOM present, count assertion passed).
  Solo rerun immediately after: **green** (~3 min incl. server boot).
  Verdict: load-contention flake — the canvas `fitView` effect is one-shot
  per signature, and under batch load its 60ms timer can fire before React
  Flow has measured nodes, collapsing the viewport transform. Not a
  regression from the splits (the same node clicks pass earlier in the same
  spec). Recorded as a known fragility; a `fitView` retry would fix it but
  was left out of scope for this behavior-preserving sweep.

## Tooling honesty

- Serena (MCP) was live for S2–S4 (symbol navigation, diagnostics, targeted
  edits). In the final S5 segment the Serena namespace fell into `error`
  (`mcp_auth` succeeded, rediscovery still failed, binary present, stale
  processes cleared — namespace then dropped entirely). Headroom likewise
  `error`. Final-segment work used the bounded native fallback (outline-first
  `rg`, ≤250-line reads, logs to `brag-output\work\sweep-s5-*.log`).
  Restarting Cursor should respawn both MCP servers. No Headroom savings are
  claimed for this segment; RTK was used for builds/tests throughout.
- No commit was made (per standing instruction).
