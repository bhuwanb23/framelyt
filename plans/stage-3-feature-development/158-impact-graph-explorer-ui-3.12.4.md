# 158 — Graph Explorer UI (Stage 3.12.4)

Follows doc 157. Spec source: `docs/plans/stage_3.12.md` section 9 (from line 347).

## Explorer (`apps/web/src/components/ide/graph/graph-explorer.tsx`)

- Mode switcher (Explore/Trace/Analyze, `graph-mode-*` testids): Explore is the working mode; Trace (`graph-trace-placeholder`) and Analyze (`graph-analyze-placeholder`) are stubs until 3.12.8/3.12.9.
- Explore renders the authorized projection (grouped plain layout until React Flow in 3.12.5): node rows (`graph-node`, `data-kind`, `data-node-id`) with kind/depth/stale/evidence; edge rows (`graph-edge`, `data-edge-type`) now labeled with endpoint titles; counts line (`graph-counts`) incl. truncated/centered flags; Refresh + Whole project (reset centered view, `graph-reset-view`).
- Inspector (`graph-inspector`): selected node title/kind/status/depth/evidence/staleness (`graph-inspector-title`) plus incident relationships split into outgoing (`graph-inspector-outgoing`) and incoming (`graph-inspector-incoming`) with target/source titles resolved from the projection.
- Deep-link focus: listens for `framelyt:focus-graph-node` (`GRAPH_FOCUS_EVENT` in `open-in-graph.ts`) → centers a depth-2 neighborhood expansion on the entity and selects it; on expand failure (id is not a Product Brain entity) falls back to the whole-project view.

## Deep-links from editors

- `openEntityInGraph(ide, entityId)` (`apps/web/src/components/ide/graph/open-in-graph.ts`): opens `section:Graph` tab and dispatches the focus event (mirrors the canvas reveal CustomEvent pattern).
- Task editor trace panel (`execution-studio.tsx`, "Why this exists"): "Open in Impact Graph" (`task-open-in-graph`) when a linked Brain requirement exists, focusing `trace.requirement.id`.
- Requirement editor (`requirements-editor-panel.tsx`): "Open in Impact Graph" (`requirement-open-in-graph`) focusing `requirement.id` (graceful fallback when the stage-3.8 Requirement is not itself a Brain entity).

## Verification

- Web build green.
- Playwright `tests/e2e/impact-graph.spec.ts`: UI signup → workspace/project → IDE; seeds a 4-entity Brain (REQUIREMENT/DECISION/GOAL/INSIGHT) + 3 relationships via same-origin API fetch (absolute `:4000` base, mirroring `apiFetch`); opens Graph tab via sidebar, asserts 4 nodes / 3 edges / counts, selects the requirement node and asserts inspector title + outgoing edge, walks Trace/Analyze stubs and back. Green (22.8s).
  - Seeding note: relationship types must satisfy `RelationshipsService.RULES` (e.g. DECISION cannot emit DEPENDS_ON — fixture uses DERIVED_FROM).
