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
