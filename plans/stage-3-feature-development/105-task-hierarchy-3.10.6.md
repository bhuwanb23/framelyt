# 105 — Task Hierarchy & Organization (3.10.6)

## Rules (pure validator `validateHierarchyMove` in shared)

Epic → Task → Subtask by `kind` + `parentId`, max depth enforced:

- EPIC children must be TASK; TASK children must be SUBTASK; SUBTASKs are leaves.
- SUBTASK requires a parent. Reparenting under self/descendant rejected (cycle guard walks the ancestor chain).
- Kind changes revalidated against existing children (no stranded children).
- Parent/child is strictly separate from dependencies (3.10.10).

Enforced server-side on create, PATCH (merged kind/parent), and bulk-move.

## Endpoints

- `POST /projects/:projectId/tasks/bulk-move` — all moves validated against a simulated tree first; any invalid move rejects the whole batch (no partial writes). Each applied move bumps version + activity.
- `POST /projects/:projectId/tasks/reorder` — persists sibling order via `priorityRank` (backlog semantics refined in 3.10.12).

## Rollups & UI

`computeRollup` (shared): leaf-based percent over the subtree, CANCELLED leaves excluded. Studio list indents by hierarchy depth; Explorer epic rows show rollup %.

## Gates proven

Unit: kind/depth/cycle matrix + rollup math (67%/50% cases). API `Subphase 3.10.6`: four invalid creates 400, epic-under-descendant reparent 400, bulk-move applies valid/moves atomically (invalid batch leaves state untouched), reorder persists ranks 0/1.
