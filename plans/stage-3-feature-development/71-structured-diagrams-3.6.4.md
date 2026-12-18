# Stage 3.6.4 — Structured Diagram Engine (Implementation Plan)

Status: Implemented against §7.4 of `docs/plans/stage_3.6.md` (subphase 3.6.4), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one placement decision: the pure layout/validation engines live in `packages/shared/src/canvas/` (not web-local), because (a) the web app has no unit-test harness, while shared runs vitest beside the 3.6.1 contracts, and (b) 3.6.7's API-side template builders reuse the same functions — one implementation, three callers (studio buttons, tests, templates).

## 2. Design

- **`diagram-layout.ts` (shared):** `layoutPositions`/`layoutDiagram` over `CanvasDocument` — LAYERED (longest-path topological layers via Kahn; cycle leftovers appended grid-style so layout always terminates and places every node), GRID (row-major), RADIAL (BFS rings around an indegree-0 root; unreached nodes join the outer ring). Deterministic sibling ordering by label. Non-nodes and connections untouched; input never mutated. Layout is an explicit toolbar action only — manual positions always win until asked.
- **`diagram-validation.ts` (shared):** advisory warnings — disconnected nodes, duplicate labels/ids, dangling edges, self-connections, missing Start/End for FLOWCHART/USER_FLOW/PROCESS_MAP. Warnings never block saving (the blocking rule set remains `validateCanvasDocument`).
- **`structured-diagram.tsx` (398) + `structured-handles.tsx` (125) + `use-diagram-viewport.ts`:** node-edge editing on the same store — local pan/zoom viewport, node drag (commits once on pointer-up), declared port handles (drag port→port or click-click; synthetic in/out handles for port-less nodes), edge hit-paths (click selects for Delete, double-click edits the label inline), keyboard via the shared shortcuts hook. Every attempted connection is pre-validated on a clone with `validateCanvasDocument` (self-connect, duplicate edge, unknown port → visible message, nothing committed) — the same validators the API enforces on save.
- **`canvas-connections.tsx`:** endpoints now honor ports (`portPoint` distributes declared ports evenly along their side; undeclared ports fall back to border-trimmed endpoints) — freeform connections unaffected.
- **Studio wiring:** view toggle (Freeform/Structured, defaults from the canvas row's `rendererType`, switchable in-session); structured toolbar segment (Add node + Layered/Grid/Radial buttons); advisory warnings bar under the notice line (`aria-label="Diagram warnings"`); inspector gains a Node-kind select. Toolbar extracted to `canvas-toolbar.tsx` (147) to hold the ≤400 line rule.
- Connection default in structured mode: `ELBOW` routing (was `CURVED` in freeform).

## 3. Tests and gate

- **Unit** (`packages/shared/src/canvas/diagram-layout.test.ts`, 11 tests): layered ordering by longest path; cycle termination with full placement; determinism; grid distinctness; radial root centering + ring distances + disconnected-on-outer-ring; `layoutDiagram` preserves connections/non-nodes and doesn't mutate input; validation clean/disconnected/duplicate/dangling/missing-start-end/non-flow cases. Shared suite: 38/38.
- **E2E** (`tests/e2e/canvas-diagram.spec.ts`): seed a FLOWCHART via API (3 nodes, 1 connection) → structured view mounts (not freeform) → disconnected-End warning visible → Add node → port→port connect (click-click) → edge label inline edit persists → Apply layered layout moves nodes → autosave → reload restores diagram, label, connections. Freeform spec re-run green after the studio refactor. Web typecheck + ESLint green; every touched file ≤ 400 lines.

Gate (blueprint §7.4): flowchart created/edited/connected/persisted; layout arranges a seeded graph; validator flags the seeded problem — proven above.

## 4. Honest deferrals

No minimap in structured view (freeform keeps its; the shared minimap is viewport-agnostic and can be mounted in 3.6.17 polish). No ELK-grade overlap avoidance or edge-crossing minimization (3.6.17 — layered/grid/radial are lean-deterministic). No swimlane enforcement or type-specific node rules beyond Start/End advisories (templates in 3.6.7 shape valid diagrams by construction). Port editing UI (add/remove/relabel ports) is not in this subphase — ports are declared by spawns/templates and rendered faithfully. Nested-group editing semantics ride on the freeform group model (3.6.3); structured-specific containment rules are deferred.
