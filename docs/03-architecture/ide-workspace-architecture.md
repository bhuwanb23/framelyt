# IDE Workspace Architecture (Stage 3.1)

Date: Dec 15, 2026. Status: 3.1.1–3.1.12 and 3.2.1–3.2.6 done. Stage 3.1 handoff in
`docs/10-stage3-1-handoff/` (validation, limits, final check, screenshot).

## Route

`/workspace/[workspaceId]/projects/[projectId]` is the IDE route. The page checks access first:

1. Signed in? No -> sign-in block.
2. Member of the workspace and project in that workspace? No -> not-found block (404 from the API).
3. Yes -> the IDE shell with that project active.

The old route `/workspace/[workspaceId]` stays. It lists projects and links into the IDE.

## Modules

```text
apps/web/src/
  app/workspace/[workspaceId]/projects/[projectId]/page.tsx   route + access proof
  components/ide/
    shell/      ide-shell (frame), top-bar, left-sidebar, error-boundary
    explorer/   project explorer (3.1.3)
    editor/     editor-area + tab-bar (3.1.2 frame, 3.1.4 editing)
    assistant/  right AI panel (3.1.2 frame, 3.1.5 runs)
    commands/   command palette (3.1.6)
    search/     global search (3.1.7)
    activity/   bottom panel (3.1.2)
    status/     status bar (3.1.2)
  features/ide/
    api/        feature-level API helpers (reserved)
    hooks/      useProjects, useWorkspaces, useBrain, useArtifacts, useApprovals, useKnowledge, useActivity
    state/      IdeProvider (UI state only, no product data)
    types/      IdeTab, IdeSession, BottomTab, re-exported shared DTOs
    utils/      reserved for small pure helpers
  lib/api/      typed wrappers: context, search, agent, activity
```

## Shell layout (3.1.2)

`IdeShell` is a full-viewport grid: top bar, then left sidebar | center | right panel, then bottom panel, then status bar. The root layout no longer centers pages in a column; non-IDE pages keep a readable width in their own container, and the global header renders only outside the IDE route. Panels that fail show a plain message through `ShellErrorBoundary`. Small screens collapse the sidebar and hide the right panel behind toggles.

Center tabs use real ids: `section:<name>`, `artifact:<id>`, `entity:<id>`. The command palette button works since 3.1.6 (Ctrl/Cmd+K, registry in `components/ide/commands/registry.ts`); global search works since 3.1.7 (Ctrl+Shift+F, TopBar Search button, or the palette Search workspace command; backend POST /workspaces/:id/search, keyword only, outsider 404).

## Explorer (3.1.3)

`components/ide/explorer/project-explorer.tsx` reads project artifacts and entities through `useArtifacts` and `useBrain`. Rows hold links only: id, title, status, version, and the entity payload for the read-only preview. No content copies live in the explorer.

- Groups come from record types (see the locked 3.1.3 plan). Headers expand and collapse and show the real count.
- Search filters by title. Favorites live in browser storage per project. Recent files are the latest eight by update time.
- The row menu renames, duplicates (artifacts), archives or restores, and toggles a favorite. Archive and restore change status only; they make no new artifact version.
- `IdeContext` carries a data refresh signal (`dataVersion` and `bumpDataVersion`). After a create, rename, duplicate, archive, or restore, every artifact and entity list reloads. The explorer, the Overview panels, and the center tabs then show the same data.
- Drag-and-drop moves are not built. The data model has no folder field, so a drop could not save. The UI footer states this.

## Editor and tabs (3.1.4)

`components/ide/editor/registry.ts` maps every artifact type to an editor kind. In 3.1 all seven types resolve to `generic`; `FUTURE_EDITOR_LABELS` names the rich-text, canvas, roadmap, structured requirement, task, and slide editors for their own feature stages. `GenericArtifactEditor` loads one artifact, edits title and content as plain text, and saves with the loaded version (`PATCH /artifacts/:id` with `expectedVersion`). A 409 shows a conflict notice: Refresh discards unsaved text and loads the current saved version; Keep editing stays. There is no merge. Archived artifacts load read-only.

- Dirty state lives in `IdeContext` (`dirtyTabIds`, `pinnedTabIds`, `saveRequests`, `closeConfirmTabId`, `lastActiveTabId`). The tab bar shows an amber dot and an "(unsaved changes)" name, supports drag reorder, pinned tabs (the x button unpins), a right-click menu, and arrow-key switching.
- All open artifact editors stay mounted (hidden while inactive), so unsaved text survives tab switching. The split pane shows the previously active tab. Entity tabs render the read-only preview in `components/ide/preview/`.
- Closing a dirty tab asks first: Save and close, Discard and close, or Cancel. An unsaved-changes guard also fires on browser unload.
- Keyboard (in `ide-shell`): Ctrl+S saves the active artifact tab (works while typing), Ctrl+W close, Ctrl+Tab / Ctrl+Shift+Tab next/previous, Ctrl+B sidebar, Ctrl+J bottom panel, Alt+1..9 jump, Esc closes the confirm dialog. Other shortcuts do not fire while typing in a field.
- No backend change: the Stage 2 PATCH with optimistic concurrency already covers save and conflict. Deferred: specialized editors, entity editing, merge, saved session (3.1.9).

## Dependency boundaries

- Components -> hooks -> lib/api -> `apiFetch` -> NestJS API -> Prisma -> SQLite. Components never touch a database.
- Artifact content comes only from the Stage 2 artifact API (`/projects/:id/artifacts`, `/artifacts/:id`).
- Project navigation comes only from the Workspace/Project APIs (`/workspaces/:id/projects`, `/projects/:id`).
- AI work goes only through the Stage 2 agent runtime (`/projects/:id/agent-runs`,
  `/projects/:id/agent-runs/async`, `/agent-runs/:id/stream`, `/projects/:id/context`,
  `/ai/generate`). The assistant stream contains persisted run/tool events, not
  model-generated tokens.
- UI state (tabs, panel open, chat mode) lives in `features/ide/state`. Product data lives in hooks and on the server. The two never mix.
- Every project-scoped call is authorized on the backend. The frontend hides nothing by trust; it only reacts to 401/403/404.

## Typed interfaces

`features/ide/types/ide.ts` re-exports the shared DTOs (`ProjectDto`, `ProductEntityDto`, `ArtifactSummaryDto`, `ApprovalDto`, `AgentRunDto`, `SearchHitDto`, `BuildContextResultDto`, `WorkspaceDto`) and adds `IdeTab`, `IdeSession`, `BottomTab`, `ChatMode`. Component props use these types.

## What 3.1.3 and 3.1.4 do not do

- Specialized rich-text, canvas, roadmap, structured-requirement, task, and slide editors are later features. 3.1 ships the generic editor and registry only.
- Assistant runs are implemented in 3.1.5 through the permission-checked test runtime.
- The palette works since 3.1.6 (search-workspace command opens global search since 3.1.7). Panel resize handles with saved sizes and fullscreen editor since 3.1.8. Session restore (tabs, panels, explorer, pinned, last project) since 3.1.9; UI flags only, never product content. Activity and status center since 3.1.10: run list endpoint gives newest-first summaries, the bottom panel polls while open, and the status bar polls API health, latest run, approvals, and jobs every 10 seconds. Retry starts a new run or job and never rewrites history. UX polish and accessibility since 3.1.11: one focus ring in globals.css, reduced-motion rule, darker light-mode muted text (#595959), skip link to `#ide-editor-region`, shared `useDialogFocus` hook traps Tab in palette, search, and close confirm and restores focus. Palette and search use real listbox options with `aria-controls`/`aria-activedescendant`. Tabs use roving tabindex with arrow/Home/End focus moves; only tab-role buttons sit inside the tablist, close/pin buttons are siblings. Editor 480 px minimum applies at lg and up only. Dev-only `@axe-core/playwright` gate in `tests/e2e/accessibility.spec.ts` asserts zero critical/serious axe violations on IDE and palette (color-contrast off, fixed by hand). No toast system, no WCAG certification claim.
- AI chat (3.2.1 + 3.2.2): the same right panel now uses server chats for Ask. Backend module apps/api/src/chat/ holds POST /projects/:id/chat (ASK only; PLAN 400 until 3.2.5, AGENT 400 until 3.2.6) and conversation routes POST /conversations, GET /projects/:id/conversations, GET /conversations/:id, GET+POST /conversations/:id/messages, PATCH and DELETE /conversations/:id. Tables chat_conversations and chat_messages store mode, archivedAt, parentId (branch later, no endpoint yet), blocksJson, toolCallsJson, metadataJson. The web hook use-ide-assistant loads the list on open, restores the remembered or latest chat, and sends Ask to the server. The browser keeps only the active chat id (key framelyt-conversation-3-2-2:<ws>:<proj>), never message text. Plan and Agent in the panel still use the Stage 2 agent-run path in 3.2.2. Those run messages are not saved as chat turns yet. The panel says this in plain words.
- Plan mode (3.2.5): PLAN sends a structured plan to the gateway (generateStructured, deterministic fake only in the test provider) and stores planJson + planStatus PROPOSED. Validation and the edit/approve/discard/execute actions live in ChatService; /plan/execute only works from APPROVED and runs the 2.6 AgentService in AGENT mode from each step first tool + toolInput. Tools never run in PLAN. The panel plan card lets a person edit, approve, discard, or run an approved plan.
- Agent mode (3.2.6): Run with Agent stays in the plan bubble. `ChatService.executePlan` creates a new AGENT run from the approved plan steps and saves the run result on the message (`runId`, `executedRunState`, `toolCallCount`, staged ids). `run-result.tsx` shows the run, its tool history, and a review link to Overview. Created drafts stay DRAFT; an `artifact.update_draft` step stages an approval; the agent never approves. A rerun makes a new run. The runtime does not write `WAITING_FOR_APPROVAL` or `RESUMED`; they stay documented states.
- Ask mode (3.2.4): Ask runs no tools and changes no project records; the read-only allowlist is ASK_READ_TOOLS in apps/api/src/agent/tools.service.ts. The 2.5 context engine scores kept blocks against the question words: uncertainty is low only with a matched entity/decision source, medium with only matched evidence or a user-chosen block, high when nothing matched. diagnostics.matchedSourceCount and the chat.sent audit record the result. The panel shows a read-only line under each Ask answer.
- AI chat interface (3.2.3): same panel, no server change, no new library. New files apps/web/src/components/ide/assistant/chat-markdown.tsx (small safe markdown: text nodes only, links http/https only, fenced code with language label + hand token colours in globals.css), message-bubble.tsx (source chips from stored sources open artifact/entity tabs; thin-sources line on high uncertainty; Copy; Edit), chat-composer.tsx (textarea Enter sends; @ menu and quick chips attach real refs; / menu rewords the prompt and sets Plan/Agent mode for /plan and /create; selected-text Explain/Improve/Analyze; Stop while starting). The panel model selector reads GET /ai/models (panel state only until 3.2.13). The hook adds stopAsk (AbortController), regenerate (new turn pair), attachReference, and failed-prompt restore. The fake test provider now echoes only the user-request tail so E2E proves markdown rendering.
- Integration validation (3.1.12): one E2E scenario in `tests/e2e/integration.spec.ts` walks signup → workspace → StudyLoop project → explorer tabs → edit/save → Ask and Agent runs → staged change → approval review in Overview → search → resize → reload restore → outsider not-found. Content setup and staged-change creation use API calls because the AI panel sends read-only steps in every mode; approval review is real UI. UI perf measured in-spec: initial load 243 ms, palette median 23 ms, tab round trip 96 ms, search 66 ms, resize 61.7 FPS, explorer first-open 177 ms (recorded miss vs < 100 ms). API baseline all PASS. No product code changed; handoff docs in `docs/10-stage3-1-handoff/`.
- No new backend endpoint for listing. Stage 3.1.5 adds only the async agent
  run and authenticated event-stream actions; artifact duplicate, archive,
  and restore-status remain the explorer actions. No new library.
- Stage 3.2.7–3.2.16 (AI completion): context inspection (`POST /projects/:id/chat/context-preview`, per-source excerpts/redaction, `chatContextSummarySchema` persisted on messages); grounded Ask with sources/uncertainty; Plan Mode with edit/approve/discard; approved-plan execution (`executePlan`) with idempotent rerun returning the original run; six AGENT-only workspace write tools forced to DRAFT through the domain services with provenance; chat streaming (`ChatStreamEvent` table, `POST /chat/stream` start + SSE replay + cancel, orphan sweep); conversation memory (summarize/compact/relevant-retrieval with `ChatConversationMemory` + suppression tombstone, keyword retrieval only); model registry (capability/configured/pricing, per-send provider/model selection validated server-side with coded 400s, env-priced cost, capability-matched fallback); reliability hardening (bounded retries excluding deterministic 4xx, active-run limits, chat rate limit, startup orphan recovery, async-run + plan-execution idempotency); advanced panel UX (selection conversions to DRAFTs, save-to-workspace with source links, deterministic suggestions, run activity cards, in-panel artifact preview, panel-scoped keyboard flow). Panel components live in `components/ide/assistant/` (chat-composer, message-bubble, plan-card, run-result, approval-card, artifact-preview) driven by `features/ide/hooks/use-ide-assistant.ts`; workspace saves go through `lib/api/workspace-actions.ts` to the same member+ artifact/entity endpoints the agent tools use. Agents still execute in-process (worker app runs diagnostic jobs only); no Redis/BullMQ deployment is proven.
