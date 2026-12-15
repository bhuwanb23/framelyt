# Subphase 3.1.7 — Global Search

Status: **Done. Validated Dec 15, 2026.** (Build 15/15, typecheck 21/21, lint 15/15, API 24 passed incl. new workspace-search test, E2E 8 passed incl. new global-search test, secret scan 313 files.)
Date: Dec 15, 2026. Prerequisite: 3.1.6 Command Palette done.

## Scope

- One new backend endpoint: `POST /workspaces/:id/search` (workspace-scoped,
  keyword only). It reuses the Stage 2.4 scoring and chunk rules from
  `KnowledgeService`. Outsider gets 404. Anonymous gets 401. Semantic mode
  gets 400 until an embedding provider exists.
- The endpoint searches four kinds in one call:
  - Projects (name and description, archived projects excluded).
  - Artifacts (title boosted, current revision text; archived excluded).
  - Product Brain entities (title boosted, flattened payload text; archived
    excluded). Response carries the entity type, so REQUIREMENT, DECISION,
    and SOURCE (research) hits group under their own labels. Entity hits also
    carry a short source preview from their source references when one exists.
  - Knowledge chunks ingested in Stage 2.4 (TEXT, ARTIFACT, ENTITY sources),
    with the same current-version and archived-source exclusion rules as the
    project search. A live artifact/entity hit is dropped when a knowledge
    hit for the same record already covers it, so results do not repeat.
- Request filters: `kind` (project | artifact | entity | knowledge),
  `entityType`, optional `projectId` (must belong to the workspace, else 404),
  `limit`. Keyword only, stated in the UI.
- Frontend (`components/ide/search/global-search.tsx`): dialog opened from the
  TopBar Search button, `Ctrl+Shift+F`, or the palette "Search workspace"
  command. Debounced search as you type, filters by group, results grouped by
  category (Projects, Artifacts, Requirements, Decisions, Research sources,
  Product Brain, Knowledge) with counts, source preview pane for the active
  row, arrow keys + Enter + mouse, loading and empty states, recent searches
  and suggested filters when the box is empty.
- Open result: same project opens a real `artifact:<id>` / `entity:<id>` tab.
  Another project navigates to that project route; the target tab is stashed
  in session storage and opened by the provider on load. Project hits navigate.
  Ingested TEXT notes have no record to open; they show as preview only.
- Recent searches: browser localStorage per workspace
  (`framelyt-recent-searches:<workspaceId>`), max 8. Browser-only, stated in UI.
- No new tables. No new library.

## Deferred

- Semantic and hybrid search (needs an embeddings provider, Feature 3 era).
- Server-side recent searches and saved searches.
- Search inside archived records (excluded, like every other list default).
