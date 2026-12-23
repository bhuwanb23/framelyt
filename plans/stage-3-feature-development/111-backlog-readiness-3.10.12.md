# 111 — Backlog Management (3.10.12)

## Backlog surface

`GET /projects/:id/tasks/backlog` returns BACKLOG tasks in `priorityRank` order, each with its Definition of Ready result. Reorder reuses the 3.10.6 endpoint (`POST .../tasks/reorder`, bulk `priorityRank` persistence). Studio Backlog view: drag-and-drop rows (HTML5 DnD → reorder endpoint), client-side text filter, per-row Ready / Not-ready badges with unmet items listed, and a possible-duplicates section.

## Definition of Ready (pure `checkDefinitionOfReady`)

Clear description · acceptance criteria · priority · dependencies identified · estimate-or-exception · owner-or-assignment-plan. Returns `{ready, unmet[], checks[]}`. The hard lifecycle gate stays the 3.10.7 BACKLOG→READY check (criteria + estimate-or-exception + cancellation reason); DoR is the refinement checklist surfaced per backlog task so not-ready work is identifiable (acceptance gate).

## Duplicates

`GET /projects/:id/tasks/duplicates` clusters open tasks by normalized title (`findDuplicateClusters`) — surfaced in API + UI, never auto-merged.

## Gates proven

Unit: DoR unmet enumeration + exception path, duplicate clustering. API `Subphase 3.10.12`: backlog order persists after reorder, bare task lists unmet items, refined task is ready, duplicate pair clustered, viewer reorder 403. E2E `execution-studio.spec.ts`: create → decompose → assign → block (advisory) → complete + verify → backlog drag-reorder, all inside the IDE (56s).
