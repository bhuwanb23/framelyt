# Subphase 3.2.4 — Ask Mode (Locked)

Status: Done.
Built Dec 16, 2026. Ask stays read-only (no tools run; ASK_READ_TOOLS
allowlist stated in tools.service.ts). 2.5 context now matches kept
sources to the question by real words: low only when a matched
entity/decision source is kept, medium when only evidence or a chosen
block matched, high when nothing matched (auto-picked newest artifact
must match too). diagnostics.matchedSourceCount added; chat.sent audit
records matchedSourceCount and readOnly:true; the question is scanned
for injection flags (audit only). Panel shows a read-only line under
every Ask answer. Gates Dec 16, 2026: format, build 15/15, typecheck
21/21, lint 15/15 (9 old warnings), package tests 30/30 (API 27, incl.
new 3.2.4 test), E2E 18/18 (new ask-mode.spec.ts), secret scan 340
files. No new endpoint, no new table, no new library.

## Objective

Ask is a safe, read-only answer from project sources only. It names its sources. When the sources do not answer the question, it says so plainly.

## What exists now (checked in code)

- `POST /projects/:id/chat` ASK: 2.5 context → model `generate` (no tools) → text + sources + uncertainty saved. PLAN 400 (3.2.5), AGENT 400 (3.2.6).
- 2.5 context: project facts, selected entity/artifact, newest artifact when nothing is chosen, decisions first, then other live entities, then keyword evidence (top 5), then history. Token budget 4000 (500 reserve + prompt estimate). Truncation marks cut blocks. Injection scan, email and long-number masking on untrusted blocks. Audit row per build.
- The tool registry already blocks writes in ASK (`ToolsService.assertModeAllows`). Ask executes no tools at all.
- Panel (3.2.3): source chips open tabs, Copy/Edit/Regenerate/Stop, thin-sources line only when uncertainty is high.

## The gap (why this subphase exists)

Uncertainty is `low` when any entity-backed source is in the context. But 2.5 puts up to 30 live entities in every build, chosen by time, not by match to the question. So an unknown claim (for example "enterprise pricing" in a project that has a requirement about due dates) can return `low` with unrelated chips. That breaks the honest missing-information rule.

## Build (smallest honest slice)

### Server (`context.service.ts`, `chat.service.ts`; no new endpoint, no new table)

- **Source-aware match.** Score each entity/decision/evidence block against the question with a small keyword score (same counting style as `knowledge.service.ts`). A block is "matched" when it shares at least one real word (length ≥ 4, stop words removed) with the question. Selected and current blocks are matched by definition — the user chose them.
- **Honest uncertainty.** `low` only when a matched entity/decision source is kept. `medium` when only evidence matched, or a selected block matched. `high` when nothing matched (project facts and history alone never count). Diagnostics gain `matchedSourceCount`.
- **Clear system words.** When nothing matched, the system prompt says: no matching source was kept; if the question is about a fact, say plainly that it is not in the sources and name what is missing. When a source matched, it says to cite the source title for each fact used.
- **Read-only allowlist, stated in code.** Export `ASK_READ_TOOLS` from `tools.service.ts` (workspace.read, project.read, product_entity.search, product_entity.read, artifact.read, knowledge.search). The chat ASK handler executes no tools. The write tools stay rejected in ASK by `assertModeAllows`. Test proves ASK changes no artifact, entity, or staged change.
- **Injection check on the question too.** The user prompt itself is scanned with the same patterns. Flags ride in the audit metadata (`ask.injectionFlags`); the prompt still runs as a normal question. Evidence blocks already get the fence, scan, and masking from 2.5.
- **Citation rendering.** Sources already ride on the assistant row and render as chips in the panel. No shape change.

### Panel (`message-bubble.tsx`)

- Source chips stay. When uncertainty is high, keep the thin-sources line.
- Add one plain line under every Ask answer: "Read-only. Ask cannot change project files." so the read-only promise is visible where the answer is read.

## Acceptance gate

1. API test PASS "Subphase 3.2.4": Ask about an ingested decision reason ("Why did we remove offline support?") returns uncertainty below `high`, the decision in `sources`, and the answer is grounded in the kept sources. Ask about a missing claim returns `high`, zero matched sources in diagnostics evidence, and the answer text is stored unchanged (no fabricated citation added by the server). Artifact counts before and after Ask are equal (read-only proof). Viewer 403, outsider 404.
2. E2E PASS `ask-mode.spec.ts`: Ask the decision question in the panel → answer shows the decision source chip and the read-only line; Ask the missing claim → thin-sources line shows.
3. Full gates PASS Dec 16, 2026: format, build 15/15, typecheck 21/21, lint 15/15, package tests 30/30, E2E 18/18, secret scan 340 files.

## Boundaries

- No tool execution in Ask. No new endpoint. No Plan/Agent (3.2.5/3.2.6). No live web claim; internal sources only. Semantic search stays 400.

## Next step

User sends 3.2.5 (Plan Mode).
