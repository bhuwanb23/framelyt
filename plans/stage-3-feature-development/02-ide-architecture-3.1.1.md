# Subphase 3.1.1 — IDE Architecture

Status: Locked (user sent the text Dec 14, 2026).
Overview: `01-ide-workspace-3.1-overview.md`.

## Goal

Build the module structure for all later studios. Load the IDE at a real project route with an authorized user. Keep every existing panel behavior the same.

## Locked scope

1. **Route `app/workspace/[workspaceId]/projects/[projectId]/page.tsx`.** The page proves access before it shows content: signed in, member of the workspace, project belongs to that workspace. Foreign project -> 404 block. Not signed in -> sign-in block. Valid -> the shell.
2. **Context `features/ide/state/ide-context.tsx`.** One place for the active project and IDE session state. Panels read it. Session state (tabs, panel open, mode) stays separate from product data.
3. **Hooks `features/ide/hooks/`.** `useProjects(workspaceId)`, `useBrain(projectId)`, `useArtifacts(projectId)`, `useApprovals(projectId)`, `useAgentRun(projectId)`, `useKnowledgeSearch(projectId)`. Each owns its load, error, and write calls.
4. **Types `features/ide/types/ide.ts`.** Re-exports of shared DTOs plus `IdeTab`, `IdeSession`, `IdePanelState`. Component props are typed from these.
5. **Module folders.** `components/ide/` gets `shell/`, `explorer/`, `editor/`, `assistant/`, `commands/`, `search/`, `activity/`, `status/` with index files. 3.1.1 fills `shell/` and moves shared panel code behind hooks. Later subphases fill the rest.
6. **lib/api/** — typed wrappers over the existing client for context build, search, agent run, approvals. Rules live here, not in components.
7. **Architecture note** `docs/03-architecture/ide-workspace-architecture.md`: module map, dependency boundaries, typed interfaces. Rules: components never call the database; artifact content only from the Stage 2 artifact API; project navigation only from Workspace/Project APIs; AI runs only through the Stage 2 agent runtime; every project-scoped call is checked on the backend.

## Boundaries

- No new backend endpoint. Access is checked by existing routes (`GET /projects/:id` returns 404 to non-members, `GET /workspaces/:id` checks membership).
- No layout change, no new panel behavior. The old overview layout stays until 3.1.2 and later.
- The old `/workspace/[workspaceId]` route stays and links to projects. Nothing breaks.
- No new libraries.

## Acceptance

- An authorized user opens `/workspace/:workspaceId/projects/:projectId` and sees the IDE.
- An outsider sees a not-found block, never project data. An anonymous user sees a sign-in block.
- Gates pass. E2E covers the new route (valid load + foreign block).
- Tracker row added.
