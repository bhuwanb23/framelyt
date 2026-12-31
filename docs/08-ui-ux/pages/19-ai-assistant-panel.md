# 19 — AI Assistant Panel (right dock, Ctrl+J)

_Source: `components/ide/assistant/*` (8 files) · toggled from TopBar; hidden in fullscreen_

## Purpose

The conversational AI surface for the current project: chat with
model selection, agent plans/runs rendered as rich cards, artifact
previews, and inline approval decisions.

## Layout zones (`aria-label="AI assistant panel"`)

1. **Header**: mode switch (`aria-label="Chat mode"`), model selector
   (`aria-label="Model selector"`).
2. **Chat history** (toggle `aria-label="Past chats"`): search chats,
   new-chat title input, chat list (`aria-label="Chat history"`),
   rename/delete (confirm), "Show archived chats".
3. **Message stream** (`aria-label="Chat messages"`): markdown bubbles
   (`message-bubble.tsx`, `chat-markdown.tsx`), thinking indicator,
   edit/regenerate/retry, suggested next steps, context-token usage
   meter (`aria-label="Context token usage"`).
4. **Composer** (`chat-composer.tsx`, `aria-label="Chat input"`):
   quick-context chips, selected-text actions, stop/send.

## Rich cards in-stream

| Component        | File                   | Role                                            |
| ---------------- | ---------------------- | ----------------------------------------------- |
| Plan card        | `plan-card.tsx`        | Agent plan: summary, steps, assumptions, risks  |
| Run result       | `run-result.tsx`       | Run outcome, activity list, generated artifacts |
| Artifact preview | `artifact-preview.tsx` | Inline preview of created artifacts             |
| Approval card    | `approval-card.tsx`    | Approve/reject agent-proposed changes inline    |
| Message bubble   | `message-bubble.tsx`   | Text, save-to-workspace, edit                   |

## Interactions & data

- Clients: `lib/api/chat.ts`, `agent.ts`, `approvals.ts`.
- Approvals: selecting an approval card reviews the exact change;
  approve/reject act immediately (server-enforced rules apply).
- Distinct from the deterministic _collaboration_ assistant
  (doc 21) and the _analytics_ agent (doc 17) — this panel is the
  general project assistant.

## States

- Empty chat: suggested prompts. Streaming output with stop control.
  Token budget warnings near limits. Offline/provider errors inline
  with retry.

## Redesign direction

- Dock should feel like a copilot: message actions on hover,
  plan/run cards with step progress, approvals as a queue header
  with count badge syncing the TopBar notification count.
- Keep labels: AI assistant panel, Chat mode/input/messages,
  Model selector, Past chats, Chat history, Context token usage.

## As built — visual replacement wave (2026-12-31)

- **Visual convergence only** (no dock recomposition): neutral primary buttons → primary tokens ×7 (approval/plan cards), error banners/chips → error-container pair, user bubbles → secondary-container, inline code → surface-highest, bulk maps (`var(--muted)`→on-surface-variant ×58, border vars→outline-variant ×35, `rounded border`→cards ×42, hovers→surface-container). Mode pills (`role=group` aria-label "Chat mode" with `aria-pressed` Ask/Plan/Agent), model selector, Past chats drawer, composer, token meter and every flow (streaming, context attach, approvals, history) unchanged.
- **Robustness fix:** `message-bubble` copy used `navigator.clipboard.writeText` with no fallback — it rejects without clipboard permission (headless), so the "Copied" confirmation never appeared (pre-existing `chat-interface` failure, unrelated to tokens). Added a textarea + `execCommand("copy")` fallback; confirmation now sets only on success.
- Specs: assistant set ×5 green (`assistant`, `collab-assistant`, `advanced-chat-ux`, `chat-interface`, `chat-models`); `wave4-surfaces` covers mode toggles + send/render. Screenshots `wave4-assistant-{light,dark}.png`.
