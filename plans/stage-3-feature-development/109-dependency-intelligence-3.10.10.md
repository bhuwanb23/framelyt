# 109 — Task Dependency Intelligence (3.10.10)

## Model

Typed directed edges (`BLOCKS` stored once from→to; RELATES_TO/DUPLICATES/SUPERSEDES informational): create (member+), remove, list per task, project graph. Self-deps, cross-project targets, and duplicate triples rejected (400/409). BLOCKS cycles rejected server-side by re-running cycle detection over the candidate graph (400 with the cycle path).

## Pure graph functions (shared)

`findBlocksCycle`, `upstreamBlockers` (transitive blocked-by), `downstreamImpact` (transitive blocked), `readyOrder` (Kahn topological, blockers first), `advisoryBlocked`. Advisory propagation is surfaced only — status is never auto-changed (blueprint gate: TASK-010 blocked → TASK-015 identified as affected).

## API & UI

`POST/GET /tasks/:id/dependencies`, `DELETE /tasks/:id/dependencies/:depId`, `GET /projects/:id/tasks/dependency-graph` (edges + advisory list). Every change writes `task.dependency_changed` activity on the from-task + audit. Editor panel: edge list with direction labels, add form (direction incl. "Blocked by" inversion), remove buttons, amber advisory banner when an upstream blocker is BLOCKED.

## Gates proven

Unit: transitive traversal, cycle detection, ready order, advisory set. API `Subphase 3.10.10`: A→B→C chain, C→A cycle 400, self 400, cross-project 400, viewer 403, A driven to BLOCKED → advisory lists B and C, edge removal clears advisory.
