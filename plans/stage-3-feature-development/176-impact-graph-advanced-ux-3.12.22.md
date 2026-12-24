# 176 — Advanced Graph UX (Stage 3.12.22)

Follows doc 175. Spec source: `docs/plans/stage_3.12.md` section 27.

## What was already there

Automatic layout (dagre via `layoutFlowNodes`), progressive expansion
(click/double-click focus + breadcrumb stack), path highlighting (Trace
mode), focus mode, minimap + controls, and the AI ask panel with
connection/dependent/evidence starters all predate this subphase.

## New in 3.12.22

- **Impact Lens presets** (`graph-lenses.ts`, pure): ALL / ENGINEERING
  (REQUIREMENT, TASK) / PRODUCT (GOAL, FEATURE, DECISION, ROADMAP,
  ROADMAP_ITEM) / EVIDENCE (SOURCE, INSIGHT, ASSUMPTION) / DELIVERY
  (MILESTONE, TASK, ROADMAP_ITEM). `applyLens` filters flow nodes and keeps
  only edges whose endpoints stay visible — a pure client view; canonical
  relationships are never touched (spec acceptance). Row of toggle buttons
  with `aria-pressed` + a visible-node counter.
- **Collapsible kind clusters / impact legend**: the legend lists each
  present kind with its accent swatch and count; clicking a chip collapses
  that kind's cluster (nodes + incident edges hidden), clicking again
  expands. STALE/INFERRED edge samples are part of the legend.
- **Saved views + bookmarks** (localStorage per project:
  `framelyt:graph-views:<projectId>`, `framelyt:graph-bookmarks:<projectId>`;
  defensive parse/serialize helpers in `graph-lenses.ts`). A view captures
  lens + collapsed kinds + center/selected node; applying restores lens/
  collapse and refocuses. Bookmarks focus their entity on click. Storage
  failures degrade to in-memory lists.
- **Node context menu** (React Flow `onNodeContextMenu`): Focus node /
  Explain with AI (opens the ask panel and asks why the entity is connected
  — the AI explanation card reuses 3.12.11) / Bookmark node / Select.
  Closes on pane click, item click, or Escape.
- **Keyboard shortcuts** on the canvas: arrows/Enter (pre-existing) plus
  Esc (close menu / reset to whole project), `f` (focus selected), `b`
  (bookmark selected) — suppressed while typing in form fields.
- Exports (3.12.21) now serialize the lens-filtered visible graph, so
  "visible graph" means exactly what is on screen under the active lens.

## Verification

- Unit (`graph-contracts.test.ts`, 73 tests): Engineering lens keeps
  REQ+TASK + mutual edge only; Product lens keeps DECISION+GOAL + their
  edge; Evidence lens keeps INSIGHT; kind collapse removes cluster + its
  edges; saved-view/bookmark parse round-trips and tolerates garbage
  (unknown lens → ALL, malformed JSON → []). Green.
- E2E (`impact-graph.spec.ts` UX tail): Engineering lens → 1 visible node;
  save "Engineering only" view → switch ALL (4 nodes) → apply view (1 node)
  → ALL; legend DECISION chip collapses the decision node, re-expands;
  right-click decision → context menu → Focus node → reset view → 4 nodes.
  Green solo (35.2s).
