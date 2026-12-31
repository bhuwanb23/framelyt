# 22 — Project Explorer, Entity Preview & Generic Editor

_Sources: `components/ide/explorer/*` · `preview/entity-preview.tsx` · `editor/generic-artifact-editor.tsx` · `editor/registry.ts`_

## Purpose

The project's object tree and the fallback surfaces: everything in a
project is reachable here, and anything without a dedicated editor
still opens somewhere useful.

## ProjectExplorer (`explorer/project-explorer.tsx`)

Grouped tree in fixed order: **Product Overview, Research, Ideation,
Canvas, Documents, Strategy, Requirements, Roadmaps, Tasks,
Decisions, Presentations, Analytics, Features** — each group maps to
artifact/entity types (Requirements → `REQUIREMENT`, Analytics →
`METRIC`, Features → `FEATURE`, …).

- Group headers expand/collapse; rows keyboard-navigable (arrows).
- Search box filters rows.
- Row **⋯ menu**: rename, duplicate (artifacts), archive/restore,
  favorite.
- Row click opens artifact tab (canvas/document/generic editor per
  registry) or entity tab.
- **Create flows**: "New document" (type picker + template picker
  with preview) lives here; canvas creation via
  `canvas-create-menu.tsx` (freeform vs structured diagram kinds).

## EntityPreview (`preview/entity-preview.tsx`) — GAP

Entity tabs (`entity:<id>`) render a **read-only** preview.
Entities are edited inside their studio panels (docs 12–18), not
here. Redesign should add an "Edit in <Studio>" deep link per type
and richer preview sections (links, relations mini-graph).

## GenericArtifactEditor (`editor/generic-artifact-editor.tsx`) — GAP

`ROADMAP`, `PRESENTATION`, `REPORT`, `DATASET` and plain
`DOCUMENT` artifacts (without a Document row) open a generic text
editor. Dedicated studio sections exist for roadmaps/presentations
but artifact tabs don't route there yet — the redesign should route
these artifact types into their studios (doc 05 registry).

## Favorites

`use-explorer-favorites` hook: favorite rows surface first
(preferences-backed, per user).

## Redesign direction

- Explorer as a proper tree control: indent guides, kind icons,
  hover actions, multi-select with bulk menu, drag-to-group.
- Keep group order + create entry points; add recent/favorites
  pinned section at top (hook already exists).

## As built — explorer convergence wave (2026-12-31)

- Tree tokenized: token rows (active = secondary-container), lucide **kind icons per group and per item type**, indent guides (`border-l` under open groups), Star/MoreHorizontal lucide row actions replacing ★/⋯ glyphs. Group order, search, row menus, create flows (New document type + template preview, canvas create menu) verbatim. The Favorites pinned section already existed on `use-explorer-favorites` and now renders with the converged rows.
- **EntityPreview** is a token card (type/version/status header, payload rows) with an **"Edit in \<Studio\>" deep link** per entity type (type→studio map mirroring `ENTITY_GROUPS`; FEATURE has no studio and gets none), opening `section:<Studio>` via the ide context. Honest read-only copy retained ("edit this record in the X studio").
- **GenericArtifactEditor** tokenized (surfaces, primary Save, error states); ROADMAP artifacts gain an "Open in Roadmaps studio" button beside the text editor — full tab-kind rerouting remains deferred (would lose artifact context; PRESENTATION already routes).
- Deferred (recorded): multi-select bulk actions and drag-to-group (groups are type-derived; no grouping data model) and the stale "arrives when the data model has a folder field" footer note stays honest.
- Verified: smoke explorer tests + `wave5-surfaces` favorite-pin/deep-link test; screenshots `wave5-explorer-{light,dark}.png`.
