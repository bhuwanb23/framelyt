# IDE Workspace Architecture (Stage 3.1)

Date: Dec 14, 2026. Status: 3.1.1 structure in place. Panels move in 3.1.2–3.1.10.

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
    shell/      layout frame (3.1.2)
    explorer/   project explorer (3.1.3)
    editor/     tabs + editor (3.1.4)
    assistant/  AI assistant panel (3.1.5)
    commands/   command palette (3.1.6)
    search/     global search (3.1.7)
    activity/   activity center (3.1.10)
    status/     status bar (3.1.10)
  features/ide/
    api/        feature-level API helpers (reserved)
    hooks/      useProjects, useBrain, useArtifacts, useApprovals, useKnowledge
    state/      IdeProvider (UI state only, no product data)
    types/      IdeTab, IdeSession, re-exported shared DTOs
    utils/      reserved for small pure helpers
  lib/api/      typed wrappers: context, search, agent
```

## Dependency boundaries

- Components -> hooks -> lib/api -> `apiFetch` -> NestJS API -> Prisma -> SQLite. Components never touch a database.
- Artifact content comes only from the Stage 2 artifact API (`/projects/:id/artifacts`, `/artifacts/:id`).
- Project navigation comes only from the Workspace/Project APIs (`/workspaces/:id/projects`, `/projects/:id`).
- AI work goes only through the Stage 2 agent runtime (`/projects/:id/agent-runs`, `/projects/:id/context`, `/ai/generate`).
- UI state (tabs, panel open, chat mode) lives in `features/ide/state`. Product data lives in hooks and on the server. The two never mix.
- Every project-scoped call is authorized on the backend. The frontend hides nothing by trust; it only reacts to 401/403/404.

## Typed interfaces

`features/ide/types/ide.ts` re-exports the shared DTOs (`ProjectDto`, `ProductEntityDto`, `ArtifactSummaryDto`, `ApprovalDto`, `AgentRunDto`, `SearchHitDto`, `BuildContextResultDto`) and adds `IdeTab`, `IdeSession`, `IdePanelState`, `ChatMode`. Component props use these types.

## What 3.1.1 does not do

- No layout change. The old shell layout stays until 3.1.2.
- No new backend endpoint. Access proof uses existing routes.
- No new library.
