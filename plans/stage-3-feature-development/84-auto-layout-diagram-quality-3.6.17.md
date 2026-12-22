# Stage 3.6.17 — Auto Layout & Diagram Quality (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.6.md` (subphase 3.6.17), lean-complete per locked decision (explicit layout actions only; quality analysis is advisory). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's layout ambition is met with two deterministic, explainable modes (tree and swimlane) layered on the 3.6.4 layout engine rather than an ELK-style constraint solver, and quality becomes a first-class shared analyzer instead of scattered warnings — which is also what 3.6.19's critique consumes.

## 2. Design

- **Layout** (`diagram-layout.ts`): `TREE` mode (clean DFS from roots, level by level) and `SWIMLANE` mode (lane assigned by the `groupId` frame's title), exposed through `LAYOUT_PRESETS` alongside the existing 3.6.4 presets. `resolveOverlaps` is exported and applied after layout in every mode except `RADIAL`: pairwise push-apart until no two node rects intersect. Layout remains an explicit user action — manual positions are never silently rewritten on load/save.
- **Quality** (`diagram-quality.ts`, `analyzeDiagramQuality`): pure shared analyzer emitting coded findings — `DISCONNECTED_NODE`, `DUPLICATE_NODE`, `INVALID_EDGE`, `OVERLAP`, `UNREADABLE_LABEL`, `EDGE_CROSSINGS`, `MISSING_START`, `MISSING_END`. Advisory only: findings never block a save (3.6.4 precedent), but the same codes feed the 3.6.19 critique report.
- **Web**: studio toolbar Tree / Swimlanes buttons applying the presets through the normal save path (a new revision, so layout changes are restorable like any edit).

## 3. Tests and gate

- **Unit:** shared `lifecycle.test.ts` — TREE DFS ordering and level assignment, SWIMLANE lane-by-frame-title assignment, `resolveOverlaps` push-apart (and its RADIAL exemption), and one test per quality code on crafted documents.

Gate (blueprint §21): messy diagrams can be re-laid-out deterministically and report concrete quality defects by code — proven above.

## 4. Honest deferrals

No ELK/constraint layout, no edge-routing optimization, no animated transitions between layouts. `resolveOverlaps` is O(n²) pairwise (see the 3.6.21 benchmark; acceptable for explicit layout actions, not a background pass). Swimlanes key off frame titles only — a renamed frame silently re-lanes its members. Quality findings have no quick-fix actions in this cut (3.6.19 adds the AI draft-fix path).
