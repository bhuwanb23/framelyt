# 18 — Impact Graph (IDE section "Graph")

_Source: `components/ide/graph/*` (12 files) · root `graph-explorer.tsx`_

## Purpose

The Product Brain visualized: every entity/artifact/relation as a
node-edge graph with mode-based analysis — explore, trace paths,
analyze impact, simulate scenarios, compare, review change
proposals, and browse history.

## Layout zones

1. **Header**: "Impact Graph" title + mode tabs
   (`role="tablist" aria-label="Graph modes"`): Explore · Trace ·
   Analyze · Scenario · Compare · Proposals · History (+ Assistant).
2. **Canvas** (center): nodes/edges (`graph-canvas.tsx`,
   `graph-node-types.tsx`), focus path (`aria-label="Graph focus path"`),
   origin dismiss, legend ("Graph legend (click a kind to collapse
   its cluster)"), Impact Lens toggle.
3. **Controls**: "Search graph nodes", "Filter by kind",
   "Saved views and bookmarks" (name input), "Export graph".
4. **Inspector / mode panels** (side): selected-node inspector +
   per-mode panels below.

## Component inventory (`components/ide/graph/`)

| File                        | Role                                        |
| --------------------------- | ------------------------------------------- |
| `graph-explorer.tsx`        | Shell: modes, canvas, controls, saved views |
| `graph-canvas.tsx`          | Node-edge rendering surface                 |
| `graph-node-types.tsx`      | Per-kind node renderers                     |
| `graph-inspector.tsx`       | Selected-node inspector                     |
| `graph-panel-trace.tsx`     | Path tracing between nodes                  |
| `graph-panel-analyze.tsx`   | Impact analysis                             |
| `graph-panel-scenario.tsx`  | Simulated changes (no writes)               |
| `graph-panel-compare.tsx`   | Subgraph comparison                         |
| `graph-panel-proposals.tsx` | Change proposals over the graph             |
| `graph-panel-history.tsx`   | Graph history over time                     |
| `graph-panel-assistant.tsx` | Grounded graph assistant                    |
| `open-in-graph-button.tsx`  | "Open in Graph" entry used across studios   |

## Interactions & data

- Client: `lib/api/graph.ts`. Projections carry kinds, staleness,
  evidence counts; queries support filters/pagination/depth-bounded
  expansion; trace returns exact paths; proposals accept/dismiss
  write through relationships (version-safe).
- "Open in Graph" buttons on entities elsewhere deep-link here.

## States

- Empty project: empty-graph view. Stale nodes badged. Scenario mode
  is explicitly non-persistent.

## Redesign direction

- Canvas is the product: force-directed layout with kind clusters,
  minimap, zoom-to-fit, keyboard traversal. Mode tabs → segmented
  control; Impact Lens as a radial highlight with legend chips.
  Inspector should preview the entity (reuse EntityPreview, doc 22).

## As built — visual replacement wave (2026-12-31)

- Frame convergence (no interaction/layout-engine changes): `graph-explorer` renders a **Graph modes segmented card** (`Explore/Trace/Analyze/Scenario/Compare/Proposals/History`, visible count text), a **Graph controls card** (`graph-filter-toolbar` — search, kind filter, expansion filters), the canvas frame, legend/error states, zoom controls, minimap chrome, inspector + all seven mode panels tokenized via bulk maps (`var(--muted)`→on-surface-variant ×40, borders/neutrals→outline-variant surfaces, errors→`text-error` ×13).
- **Data colors kept deliberately:** node-kind accent colors (`GRAPH_KIND_ACCENTS`) and export/risk palettes (`graph-export`/`graph-flow`) are semantic encodings, not chrome — untouched. The layout engine, node/edge model, and shared `graph-contracts` are unchanged (kind length remains 17).
- Specs: `impact-graph` green; new `wave4-surfaces.spec.ts` (mode switch via `graph-mode-*` testids, search → select → inspector). Screenshots `wave4-graph-{light,dark}.png`.
