# 160 — Graph Navigation & Interaction (Stage 3.12.6)

Follows doc 159. Spec source: `docs/plans/stage_3.12.md` section 11 (from line 438).

## Exploration controls (`apps/web/src/components/ide/graph/graph-explorer.tsx`)

- **Click-to-focus / neighbor expansion**: node double-click and inspector "Expand around" (`graph-inspector-expand`) center a depth-2 neighborhood expansion on the entity (`applyExpansion`, shared with the 3.12.4 deep-link handler). Single click still selects for the inspector.
- **Breadcrumb path**: focusing pushes the previous center onto a focus stack (`{centerId, label}` sampled from the outgoing projection); `graph-breadcrumb` renders the trail with clickable ancestors (`graph-breadcrumb-chip`) and the current center as plain text. Navigating truncates the stack and reloads that level (null → whole-project load). Header "Whole project" (`graph-reset-view`) clears the stack via `resetToProject`.
- **Zoom/pan/minimap**: React Flow `<Controls>` (bottom-left) and `<MiniMap pannable zoomable>` (bottom-right); `fitView` re-runs when the projection signature (center + node set) changes, via a `GraphCanvas` inner component under `ReactFlowProvider` using `useReactFlow`.
- **Keyboard navigation**: canvas wrapper is `tabIndex={0}` with `onKeyDown` (mirroring canvas `structured-diagram`): ArrowDown/Right/Up/Left cycle inspector selection through projection node order; Enter focuses (expands) the selected node.
- **Collapse**: in the projection model there is no persisted subtree state to collapse; collapsing an expansion = breadcrumb/root reset to the whole-project view (documented behavior, no fake tree state).

## Verification

- Web build green.
- E2E (`impact-graph.spec.ts` extended): controls + minimap visible; ArrowDown moves inspector selection (title changes); Enter centers the view (breadcrumb + "centered view" counts); breadcrumb root chip restores the 4-node project graph; inspector "Expand around" re-centers; reset restores. Green.
