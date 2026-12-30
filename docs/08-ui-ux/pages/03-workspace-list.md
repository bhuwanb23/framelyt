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
