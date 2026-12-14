# IDE Workspace Architecture (Stage 3.1)

Date: Dec 14, 2026. Status: 3.1.2 shell in place. Explorer content (3.1.3), editor (3.1.4), assistant runs (3.1.5), palette (3.1.6), search (3.1.7), resize (3.1.8), persistence (3.1.9) follow.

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

Center tabs use real ids: `section:<name>`, `artifact:<id>`, `entity:<id>`. The split editor is a state flag with an empty pane slot until its subphase. The command palette button and global search slot are visible in 3.1.2 but inert (labeled as arriving in 3.1.6 / 3.1.7); they never pretend to work.

## Dependency boundaries

- Components -> hooks -> lib/api -> `apiFetch` -> NestJS API -> Prisma -> SQLite. Components never touch a database.
- Artifact content comes only from the Stage 2 artifact API (`/projects/:id/artifacts`, `/artifacts/:id`).
- Project navigation comes only from the Workspace/Project APIs (`/workspaces/:id/projects`, `/projects/:id`).
- AI work goes only through the Stage 2 agent runtime (`/projects/:id/agent-runs`, `/projects/:id/context`, `/ai/generate`).
- UI state (tabs, panel open, chat mode) lives in `features/ide/state`. Product data lives in hooks and on the server. The two never mix.
- Every project-scoped call is authorized on the backend. The frontend hides nothing by trust; it only reacts to 401/403/404.

## Typed interfaces

`features/ide/types/ide.ts` re-exports the shared DTOs (`ProjectDto`, `ProductEntityDto`, `ArtifactSummaryDto`, `ApprovalDto`, `AgentRunDto`, `SearchHitDto`, `BuildContextResultDto`, `WorkspaceDto`) and adds `IdeTab`, `IdeSession`, `BottomTab`, `ChatMode`. Component props use these types.

## What 3.1.2 does not do

- No explorer tree content (3.1.3), no artifact editing (3.1.4), no real AI runs (3.1.5).
- The palette and workspace search are slots only (3.1.6, 3.1.7). No resize handles (3.1.8). No saved session (3.1.9).
- No new backend endpoint. No new library.
