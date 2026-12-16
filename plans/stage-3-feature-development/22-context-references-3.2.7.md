# Subphase 3.2.7 — Context and References: The AI Knows What You Are Working On

Status: **Done (Dec 16, 2026).** Parent: `plans/stage-3-feature-development/15-ai-chat-3.2-plan.md` row 3.2.7.
Depends on 3.2.6. Reuses the 2.5 context engine, 3.2.3 `@` picker/chips, and 3.2.4 source matching. No new engine.

## Goal

Every send uses the correct authorized project context, and the user can see exactly what that context is before and after sending. Switching projects never leaks the previous project's references, selection, or inspector state into the new conversation.

## What is built

1. **Structured selected text (server).**
   - `selectedText` on `buildContextRequestSchema` and `sendChatRequestSchema`; the context engine adds a `SELECTED_TEXT` block after the selected/current artifact. It goes through the same injection scan and sensitive-data masking as every untrusted block, and it counts as a user-chosen source for 3.2.4 matching.
   - The stored user message keeps the user's exact prompt. Selected text is never concatenated into it.

2. **Context snapshot everywhere.**
   - `chatContextSummarySchema` (projectId, builtAt, tokenBudget/tokensUsed, sources with excerpts, droppedRefs, dropped/truncated block counts, uncertainty, matched count).
   - Returned as `context` on every `sendChatResponse`, stored on the assistant message metadata, audited with token/drop counts, and restored into the inspector on conversation reload.
   - Sources carry a 240-char `excerpt` of the kept text so source preview is real, not decorative.

3. **Pre-send inspection.**
   - `POST /projects/:id/chat/context-preview` runs the same engine with no model call and no persisted message. Any project member may inspect (viewer included); outsiders get 404, anonymous 401.
   - Web inspector: token bar with budget/method/built-time, per-source kind/title/version/tokens/excerpt, dropped-reference alert naming the count left out, truncation note, Refresh button, and automatic sequence-guarded refresh when references or the active tab change.

4. **No-leakage on project switch.**
   - Server: foreign entity/artifact references are dropped into `droppedRefs` and never rendered or prompted (proven for entities in both preview and send paths).
   - Client: the project-switch reset now also clears `references` and the inspector snapshot (previously references survived a switch in local state).

## Tests

- API (`apps/api/src/main.test.ts`, "Subphase 3.2.7"): preview keeps same-project entity + selected text, drops the other project's entity (absent from sources and from the serialized body), reports tokensUsed within budget with excerpt and builtAt; viewer preview 200 / outsider 404 / anonymous 401; send keeps the exact prompt, returns the snapshot, and the snapshot survives `GET /conversations/:id` reload.
- E2E (`tests/e2e/context-references.spec.ts`): attach via the `@Requirement` chip, inspector shows token numbers and the selected source, chip removal works, re-attach then project switch leaves no trace of the old project in the new panel.

## Gates (Dec 16, 2026)

- Build 15/15, typecheck 21/21, API 3.2.7 test pass, new E2E pass.
- Baseline note: Playwright `webServer` timeouts raised from 120s to 300s because this machine (running a parallel project) starts servers slowly; the agent-mode baseline spec then passes.

## Limits carried forward

- History in a preview is empty (the inspector previews references/selection/active artifact; a real send still includes stored conversation history).
- The legacy direct-run panel path still folds selected text into its knowledge-search query; it is reconciled in 3.2.8/3.2.9.
- Token counts remain the engine's chars/4 estimate, labelled as such in the UI.
