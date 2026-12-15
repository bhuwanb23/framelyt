# Subphase 3.1.3 — Project Explorer (Locked)

Status: **Locked by assistant after code check. Build now.**
Date: Dec 14, 2026. Prerequisite: 3.1.2 shell done and gated.

## Objective

Structured navigation for product records in the active project. The explorer
stores no content. It shows links to real artifacts and Product Brain entities.
Click opens a center tab. Manage actions call the real API and refresh the list,
so the explorer and the backend agree.

## What exists today (verified in code)

- Left sidebar (3.1.2): FEATURES buttons open section tabs; PROJECT EXPLORER and
  FAVORITES are plain-text slots; RECENT ARTIFACTS opens read-only artifact tabs.
- `useArtifacts(projectId)` lists summaries. `useBrain(projectId)` lists entities
  with `includeArchived=true`. Entities are not shown in the sidebar today.
- Artifact API: create, list, get, PATCH title/status/content with
  `expectedVersion`, versions, restore. Title-only PATCH makes no revision.
- Artifact PATCH refuses `status: ARCHIVED` by schema. No archive endpoint.
  No duplicate endpoint. Update and restore on an archived artifact return 409.
- Entity API: update title with `expectedVersion` (increments version), plus
  `POST /entities/:id/archive` and `/restore` (DRAFT/ACTIVE → ARCHIVED → ACTIVE).
- No library is needed. No new database table.

## The explorer

Sections, in this order, mapped to real records:

| Explorer section | Source                                                     |
| ---------------- | ---------------------------------------------------------- |
| Product Overview | FEATURES slot stays. Shows an overview note; no fake data. |
| Research         | SOURCE entities                                            |
| Ideation         | INSIGHT + OPPORTUNITY entities                             |
| Canvas           | Artifacts of type CANVAS                                   |
| Documents        | Artifacts of type DOCUMENT                                 |
| Strategy         | GOAL + PRODUCT entities                                    |
| Requirements     | REQUIREMENT entities                                       |
| Roadmaps         | MILESTONE entities + ROADMAP artifacts                     |
| Tasks            | TASK entities                                              |
| Decisions        | DECISION entities                                          |
| Presentations    | PRESENTATION artifacts                                     |
| Analytics        | METRIC entities                                            |
| Features         | FEATURE entities                                           |
| Recent files     | Latest 8 artifacts and entities by `updatedAt`             |

Each group header shows the real count. Each row shows the title, a small
status label when the record is DRAFT or ARCHIVED, and opens a tab on click:
`artifact:<id>` or `entity:<id>`.

## Required behavior

1. **Project switcher on top.** The top bar already switches projects by route.
   The explorer adds no second switcher. It reads the active project from
   `IdeContext`. When no project is active, it shows "Choose a project first."
2. **Expandable folders.** Group headers are buttons. Click expands or
   collapses. State lives in the explorer component only.
3. **Nested artifacts.** A group lists its records as nested rows under the
   header. Deeper nesting does not exist in the data model. The explorer does
   not invent folders that the backend cannot store.
4. **Search within explorer.** One text field filters rows by title as the user
   types. Empty text shows the grouped tree.
5. **Favorites.** A star button on each row toggles a favorite. Favorites are
   kept in `localStorage` under one versioned key per project
   (`framelyt-explorer-favorites:<projectId>`). A FAVORITES group at the top
   lists starred records. Favorites are a browser preference only. They are
   not shared with other users. That limit is stated in the UI.
6. **Recent files.** Always visible under the groups. Opens tabs like the tree.
7. **Status indicators.** Each row shows DRAFT or ARCHIVED when the record is
   not ACTIVE. A dot or label is enough. ACTIVE shows no label.
8. **Context menus.** The ⋯ button on a row opens a small menu with:
   - Open (always)
   - Rename (artifacts and entities)
   - Duplicate (artifacts only — see below)
   - Archive (artifacts and entities — see below)
   - Add to favorites / Remove from favorites
     Esc closes the menu. Clicking outside closes the menu. Menu items are real
     buttons.
9. **Rename.** Inline input in the row. Enter saves, Esc cancels. For an
   artifact: PATCH title only with `expectedVersion = currentVersion`. For an
   entity: PATCH title with `expectedVersion = version`. On 409 the explorer
   shows "Changed since last load. Reloaded the list." and reloads.
10. **Duplicate (artifacts).** New backend route `POST /artifacts/:id/duplicate`
    (member+). It reads the current revision and creates a new artifact in the
    same project and type, titled `"<title> (copy)"`, status DRAFT, version 1,
    with the same content. It writes an `artifact.created` audit row and the
    normal `artifact.created` event through the store. The copy is a separate
    record. The original is unchanged. No shared content row. The explorer
    cannot do this alone because the list API hides content.
11. **Archive (artifacts).** New backend route `POST /artifacts/:id/archive`
    (member+) and `POST /artifacts/:id/restore` (member+). Archive sets status
    ARCHIVED and increments `currentVersion` by 1 without a new revision (the
    existing `updateTitleAndStatus` path, direct in the service). Restore sets
    status ACTIVE. Both are blocked on an archived project (409). Archive on an
    already archived artifact returns the record unchanged. Restore on a
    non-archived artifact returns 400. Both record a change row and an audit
    row. Entities already have archive/restore. The menu calls them.
12. **Drag-and-drop organization.** HTML5 drag and drop, no library. Dragging a
    row onto a group header moves the record's _display group_ only if that
    group is a valid target for its type. Because the data model has no folder
    field, a drop cannot change stored data. To stay honest, this subphase
    does **no drop-to-move**. It shows the drag handle affordance only if a
    later feature adds a folder field. The drag requirement is deferred, and
    the reason is stated here and in the UI footer note. See "Deferred".
13. **Keyboard navigation.** Group headers and rows are real buttons. Tab moves
    through them. Enter opens. The ⋯ menu is reached by Tab. Arrow keys inside
    a group move focus between rows (roving focus with `onKeyDown`).
14. **Archived hidden by default.** The explorer hides ARCHIVED records. A
    "Show archived" checkbox reveals them with their label. Overview panels
    keep their current behavior.
15. **Loading and errors.** 3 skeleton rows while lists load. A load error
    shows as plain alert text. Action errors show in the explorer and the list
    reloads.

## Integration

- Connects to: Project Domain via `IdeContext.projectId`; Artifact Engine via
  `useArtifacts` + new `lib/api/artifacts.ts` wrapper (rename/duplicate/
  archive/restore); Product Brain via `useBrain` (rename/archive/restore,
  read-only payload preview).
- Entity tabs in the center show a read-only preview: title, type, status,
  version, and the payload as definition list text. Full entity editing stays
  out (Feature 3 era, same boundary as 3.1.4).
- No new endpoint for listing. No new table. No new library.

## Files

- `packages/shared/src/artifacts.ts`: add `duplicateArtifactSchema`,
  `archiveArtifactSchema` (empty body, still strict), `restoreArtifactSchema`
  already exists as the version restore — do not reuse that name. Archive and
  restore take no body. Use one empty strict schema `artifactActionSchema`.
- `apps/api/src/artifacts/artifacts.store.ts`: no change. The service uses
  `createArtifactWithRevision` and `updateTitleAndStatus`.
- `apps/api/src/artifacts/artifacts.service.ts`: `duplicateArtifact`,
  `archiveArtifact`, `restoreArtifactStatus`.
- `apps/api/src/artifacts/artifacts.controller.ts`: 3 new POST routes.
- `apps/api/src/main.test.ts`: one new test for duplicate, archive, restore,
  archived-project block, and outsider 404.
- `apps/web/src/lib/api/artifacts.ts`: `renameArtifact`, `duplicateArtifact`,
  `archiveArtifact`, `restoreArtifact`.
- `apps/web/src/features/ide/hooks/use-ide-artifacts.ts`: add `rename`,
  `duplicate`, `archive`, `unarchive` actions that reload after success.
- `apps/web/src/features/ide/hooks/use-ide-brain.ts`: add `rename`, `archive`,
  `restore` actions that reload after success.
- `apps/web/src/features/ide/hooks/use-explorer-favorites.ts`: new. localStorage
  favorites per project.
- `apps/web/src/features/ide/types/ide.ts`: `ExplorerItem` union type.
- `apps/web/src/components/ide/explorer/project-explorer.tsx`: new. The tree.
- `apps/web/src/components/ide/explorer/index.ts`: export it.
- `apps/web/src/components/ide/shell/left-sidebar.tsx`: replace the placeholder
  blocks with `<ProjectExplorer />`. Keep FEATURES buttons. Recent files move
  into the explorer; drop the old RECENT ARTIFACTS block.
- `apps/web/src/components/ide/editor/editor-area.tsx`: entity tabs show the
  read-only preview from `useBrain`.
- `tests/e2e/smoke.spec.ts`: create an artifact in Overview, see it in the
  Documents group, open it from the explorer, rename it from the menu, archive
  it, confirm it leaves the tree.
- `docs/03-architecture/ide-workspace-architecture.md`: explorer module note.
- `docs/07-development-plan/03-progress-tracker.md`: 3.1.3 row.

## Deferred (honest)

- Drag-and-drop moves: no folder or section field exists in the data model.
  Adding one is a schema change for a later feature, not this subphase. The
  explorer footer states this.
- Nested folders beyond one level: same reason.
- Favorites sync across devices: browser-only in this subphase.
- Entity duplicate: not requested by the acceptance text, which speaks of
  artifacts. Entities get rename and archive only.

## Acceptance

- Creating, renaming, archiving, or opening an artifact is reflected in the
  explorer and the backend. Proven by the API test (duplicate/archive/restore)
  and the E2E flow (create → see in explorer → open → rename → archive).
- Gates pass: build, typecheck, lint, API tests, E2E, secret scan.
- No duplicate artifact content is stored by the explorer. Rows hold ids and
  titles from list calls only.
