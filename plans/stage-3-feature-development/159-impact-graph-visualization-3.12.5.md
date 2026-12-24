# 159 — Node & Edge Visualization (Stage 3.12.5)

Follows doc 158. Spec source: `docs/plans/stage_3.12.md` section 10 (from line 391).

## Dependencies

`@xyflow/react` ^13.1.0 + `elkjs` ^0.12.2 installed in `apps/web` (spec-locked choices). Two integration fixes were required:

- elkjs must be imported via `elkjs/lib/elk.bundled.js` — the main entry requires `web-worker`, which Next cannot resolve.
- xyflow v13 generics reject interface-typed node data; `GraphFlowNodeData` is a type alias (implicit index signature).

## Pure mapping (`graph/graph-flow.ts`, unit-tested)

- `projectionToFlow()` — nodes: `type: "product"`, data carries title/kind/status/depth/stale/evidenceCount; edges: label = relationship type, `data` = {type, provenance, verificationStatus}; CONFIRMED = solid default stroke, INFERRED = `strokeDasharray: "6 4"`, STALE verification = red stroke; className `graph-edge-confirmed|inferred` (+ `graph-edge-stale`).
- `GRAPH_SPECIALIZED_KINDS` = REQUIREMENT/DECISION/TASK/MILESTONE/METRIC; `GRAPH_KIND_ACCENTS` per-kind chrome colors.

## Node components (`graph/graph-node-types.tsx`)

Single `product` node type dispatched by kind: specialized kinds get accent-bordered chrome, others generic. Every node renders title, kind · status · evidence count, STALE badge when stale (`graph-node-stale-badge`), left/right handles for ELK RIGHT flow, and stable testids (`graph-node`, `data-kind`, `data-node-id`).

## Layout (`graph/graph-layout.ts`)

ELK layered layout (RIGHT, orthogonal routing, 24px node spacing / 56px layer spacing) over 220×64 node boxes; positions cached by projection signature (sorted node ids + edge id/type/provenance tuples) in a module-level Map; deterministic 4-column grid fallback if ELK throws or returns incomplete children.

## Explorer integration

Canvas placeholder replaced with `<ReactFlow fitView padding 0.2 minZoom 0.2>` in an explicit-height (440px) panel — a flex-1 wrapper inside the scrollable column collapsed to height 0 and nodes overflowed at 0,0 (caught by screenshot). Node clicks feed the existing inspector selection; the textual edge list remains under the canvas for accessibility/stable testids.

## Verification

- Unit (`graph-contracts.test.ts`, 23 total): mapping (kinds/data, confirmed vs inferred dash + classes, stale stroke), specialized-kind set + registry shape, `layoutFlowNodes` numeric distinct positions (ELK or grid path). Cross-package imports from web sources verified working under the api vitest runner.
- E2E (`impact-graph.spec.ts` extended): `.react-flow__node` count 4, REQUIREMENT-kind node visible, `.graph-edge-confirmed` count 3 — green (2.7m incl. layout/hydration).
- Web build green.
