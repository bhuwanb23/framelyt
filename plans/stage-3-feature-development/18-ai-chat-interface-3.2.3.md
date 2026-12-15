# Subphase 3.2.3 — AI Chat Interface (Locked)

Status: Done.
Built Dec 15, 2026. Same panel, no new tree, no server change,
no new library. The renderer is a small safe hand-written one (text
nodes only, links http/https only). Source chips open real tabs when
refId matches an artifact or entity; PROJECT/HISTORY/EVIDENCE chips
are plain labels. Model list comes from GET /ai/models; the choice is
panel state only until 3.2.13 (stated in the selector title). Stop uses
AbortController on the Ask fetch. Edit loads text into the composer and
resends as a new turn (history is not rewritten). Regenerate appends a
new turn pair. Test-provider echo now returns the user request tail
(3.2.3 change in packages/ai-core) so the E2E can prove markdown.
Gates Dec 15, 2026: build 15/15, typecheck 21/21, lint 15/15 (9
pre-existing warnings), package tests 30/30, E2E 17/17 across runs
(the full run hit the known signup flakes; failed tests passed alone;
the new axe scrollable-region fix was verified alone 4/4), secret scan
335 files. User sends 3.2.4 (Ask Mode) next.

## Objective

A polished chat in the same right panel. Users start chats, pick a mode, attach context, and read good answers without leaving the IDE.

## What exists now (checked in code)

- 3.2.2: server chats, history list, New chat / search / archive / rename / delete. Ask saves on the server. Plan/Agent use the Stage 2 run path and are not saved as chat turns yet.
- Panel today: plain text bubbles, one-line input, static model select ("Test provider" only), reference chips, Attach active/selection buttons, Retry on error, Cancel run for Plan/Agent.
- Server already returns per-answer `sources` (kind, refId, title, version), `uncertainty`, and provider/model in message metadata. The panel does not show them yet.
- `GET /ai/models` exists (`ModelsResponse`: activeProvider, defaultModel, models with displayName + capabilities). The web app never calls it.
- `apiFetch` accepts an external AbortSignal. Ask sends have no stop path today.

## Design choices (smallest honest build, same panel, no new tree)

### Markdown and code (new `chat-markdown.tsx`)

- Small safe renderer: headings, bold, italic, inline code, links (http/https only; other links show as plain text), lists, blockquotes, rules, pipe tables, fenced code blocks with a language label.
- All text renders as React text nodes. Model output is never injected as raw HTML.
- Code colour: tiny hand-made token colour for comments, strings, numbers, keywords. No new library. Colours live in globals.css (light + dark).
- User bubbles stay plain text (safe, and what the user typed).

### Message bubbles (new `message-bubble.tsx`)

- User right, assistant left with "Framelyt AI" label, model name when known.
- Source chips under each assistant answer (from stored `sources`). A chip opens a real tab when its refId matches a project artifact or entity; PROJECT and HISTORY chips are plain labels. High uncertainty adds one plain line: "Sources are thin for this answer."
- Run messages (Plan/Agent) keep the event list under the bubble.
- Assistant actions: Copy response (clipboard, "Copied" feedback). User actions: Edit (loads text into the composer).
- Honest edits: Edit + resend sends a new turn. Old turns stay in server history. The plan says this; the UI does not claim history rewrite.

### Composer (new `chat-composer.tsx`)

- Textarea, grows to 5 rows. Enter sends, Shift+Enter adds a line.
- While a send runs: typing dots in the pending bubble and a Stop button. Stop aborts the Ask fetch (`AbortController`): the pending bubble goes, the typed text returns to the composer, and the panel shows "Generation stopped." No fake stream. Plan/Agent keep the existing Cancel run button.
- On send error the typed text returns to the composer too. Retry stays.
- Quick context chips row: `@CurrentDocument`, `@ProductBrain`, `@Research`, `@Requirement`, `@Roadmap`. Each attaches real references or says plainly that none exist (Roadmap has no entity type; it matches artifacts with "roadmap" in name/type).
- Typing `@` opens a menu (active document, then matching artifacts/entities by type word). Choosing one attaches the reference and removes the typed token. `@ProductBrain` attaches up to the reference cap of real entities; `@Research` attaches SOURCE entities.
- Typing `/` opens a command menu: `/research`, `/plan`, `/create`, `/critique`, `/summarize`, `/compare`. Choosing one replaces the token with a prompt prefix (and sets Plan/Agent mode for `/plan` and `/create`). Prefixes say "from my workspace sources" where relevant. No live web claim.
- Menus follow the 3.1.11 pattern: listbox + options, `aria-activedescendant` on the textarea, arrows + Enter + Esc.
- Selected-text actions: when text is selected in the editor, three buttons appear — Explain selection, Improve selection, Analyze selection. Each attaches the selection and starts the matching prompt in the composer.
- Model selector: real list from `GET /ai/models`, honest name ("Test model (fake)" when no key). The choice is stored in panel state only. The server still picks the active provider until 3.2.13. The selector title says this. No fake model switch.

### Hook changes (`use-ide-assistant.ts`)

- `AssistantMessage` gains `sources`, `uncertainty`, `provider`, `model` from the stored row/response.
- `stopAsk()` aborts the in-flight Ask send and restores the draft text (returned to the panel).
- `regenerate()` resends the last user prompt (in-session refs remembered per assistant message; after reload it uses current references). It appends a new turn pair, like a new question. Old answers stay.
- Failed sends expose the failed text so the composer restores it.

### Conversation history

- Same list, restyled rows: title, message count, date. Collapse toggle ("Past chats") so the message view gets the space. Search, archived checkbox, rename, archive, delete stay.

### CSS (`globals.css`)

- `.chat-code-*` token colours for light and dark. Typing-dot keyframes (the 3.1.11 reduced-motion rule already stops animation).

## Acceptance gate

1. E2E PASS: Ask answer renders markdown (**bold** and a fenced code block round-tripped through the server via the test-provider echo), shows a source chip for the open spec, and the chip opens its tab. Axe green (scrollable message area fixed with tabIndex + label; verified 4/4 alone).
2. E2E: `@` menu attaches the current document as a chip. `/summarize` menu turns the draft into a Summarize prompt. Regenerate adds a second answer. Edit loads the user text back into the composer. Copy shows "Copied".
3. Full gates PASS Dec 15, 2026: format, build 15/15, typecheck 21/21, lint 15/15, package tests 30/30, E2E 17/17 across runs (known signup flakes in full runs, reran clean), secret scan 335 files.

## Boundaries

- No server changes. No Plan/Agent server turns (3.2.5/3.2.6). Model choice does not switch the model yet (3.2.13). Token streaming stays buffered (3.2.9). No history rewrite on edit. No new library.

## Next step

User sends 3.2.4 (Ask Mode).
