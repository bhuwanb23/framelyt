# 03 — Workspace list (`/workspace`)

_Source: `apps/web/src/app/workspace/page.tsx` · `lib/api/workspaces` (via hooks)_

## Purpose

The signed-in home base: every workspace the user belongs to, with
create/rename/archive lifecycle. Clicking a workspace opens its home
(doc 04).

## Layout zones

1. **Site header** (shared layout).
2. **Page heading** `h1` "Workspaces".
3. **Create form**: "new workspace name" input + "create workspace"
   button.
4. **Workspace cards/list**: name (link), archive/restore actions,
   inline rename (draft state).

## Components & actions

| Element            | Behaviour                                      |
| ------------------ | ---------------------------------------------- |
| Create workspace   | Name input → POST creates, appears in list     |
| Workspace row/link | Routes to `/workspace/[workspaceId]`           |
| Rename inline      | Draft text → save/cancel                       |
| Archive / Restore  | Status toggle; archived items visually demoted |

## Data

`GET/POST/PATCH /api/v1/workspaces` (+ archive). Membership-scoped:
only the user's workspaces render. Unauthenticated → redirected to
`/login` by the auth layer.

## States

- Empty state (zero workspaces): prompt to create the first.
- Loading skeleton while fetching; error banner on failure.

## Redesign direction

- Card grid with workspace avatar/initials, member count, project
  count, last-opened timestamp; archived section collapsed at bottom.
- Quick-create inline card (dashed border) instead of a bare form row.
- Search/filter when list grows; keep "new workspace name" label
  semantics for test stability or update tests with the redesign.

## Accessibility

List semantics (`ul/listitem`), rename as real form controls,
archive actions announced via `aria-live` polite region.

## As built — Wave 2 redesign (2026-12-30, from `prototype_ui/html/workspace_list.html`)

- Page renders inside the shared `AppFrame` (`components/workspace/app-frame.tsx`):
  collapsible left rail (brand, search ⌘K, Primary nav Landing/Login/
  Workspace List/Workspace Home/IDE Shell/Settings, dark profile card from
  the real session) + top bar (ask/command, live StatusBadge, New
  Workspace → focuses the create field, session initials, Sign out).
  The site header/footer hide on `/workspace*` (route-aware layout).
- Panel: "Workspace List" H1 + prototype subtitle; **real KPI strip**
  (Active/Archived counts from the loaded list — `WorkspaceDto` has no
  member/project counts, so the prototype's "Total Members" and per-row
  member counts are replaced by an updated-date); create-form card
  (label/ids/button text preserved: `new-workspace`, "Create workspace");
  filter search (`workspace-search-input`, the AppFrame ⌘K target) with
  real "{n} environments" count; rows with initial-letter tile, name
  link, role chip, Active/Archived Badge, and preserved rename/archive
  controls (name is the link — controls can't nest in a whole-row link).
- Deferrals: AI tools rail group and notifications bell dropped (no real
  destinations on these routes yet).
- Verified by `tests/e2e/workspace-redesign.spec.ts` (KPIs, create,
  filter, rename, rail collapse) + smoke/workspace-ops regression.

## Fix pass (2026-12-30)

- **Contextual rail nav:** Landing/Login items removed; Workspace Home /
  Open IDE render only with context (they previously self-looped to
  `/workspace` — the reported "path not working" bug). Mobile gets a
  chip nav row under the top bar (rail is `md+` only; mobile previously
  had no navigation). Sign-out moved into the profile card (LogOut icon).
- **Sign-in gate:** a 401 load failure renders the shared
  `WorkspaceGate` sign-in block instead of a bare alert; other failures
  keep the alert plus a Retry button re-running `load()`.
- **Inline rename:** pencil button (`aria-label="Rename {name}"`) toggles
  the rename input (Enter/button saves via the existing OCC rename, Esc
  cancels) — rows no longer permanently show inputs. Save button text
  "Rename" preserved.
- **Toolbar create row** replaces the stacked card (label/input/Create
  on one row, same `new-workspace` contract); **Total Workspaces** KPI
  replaces the permanent Archived-0 card; filter moved into the list
  toolbar beside the "{n} environments" count.
- Verified by `tests/e2e/redesign-fixes.spec.ts` + updated Wave 2 spec.
