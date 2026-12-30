# 14 — Execution Studio / Tasks (IDE section "Tasks")

_Source: `components/ide/tasks/execution-studio.tsx` · `task-editor-panel.tsx`_

## Purpose

Delivery surface: Epics → Tasks → Subtasks across sprints, with AI
decomposition, duplicate detection, execution runs, and OCC-safe
editing.

## Layout zones

1. **Execution Explorer rail** (left): hierarchy navigation.
2. **Studio header** + **Progress** and **Risks** summaries.
3. **Sprints**: sprint selector/switcher.
4. **Execution Agent** panel: agent runs over the plan.
5. **Create task**: title, **task template** picker, **capture from
   requirement** entry.
6. **AI decomposition**: break a task into subtasks (preview → accept).
7. **Backlog** with filter; **Possible duplicates** scan results.
8. **Task detail editor** (`task-editor-panel.tsx`): fields, status
   transitions, estimates, comments, dependencies, assignments.
9. **Execution runs / activity** feed.

## Interactions & data

- Client: `lib/api/tasks.ts`. Hierarchy rules: Epic → Task → Subtask
  (depth enforced); templates pre-fill type/criteria/estimate.
- **OCC**: edits are version-checked; same-field conflicts return
  structured conflict DTOs rendered as merge choices — never silent
  last-write-wins.
- Duplicate guard: same normalized title + source link on an open
  task → 409 with the existing task key.

## States

- Empty sprint/backlog guidance. Decomposition preview is discardable.
  Conflict state blocks save until resolved field-by-field.

## Redesign direction

- Board + list dual view (sprint columns for status flow, list for
  density). Progress/Risks become a slim KPI strip. Duplicate scan
  and decomposition previews as slide-over drawers.
- Keep hierarchy indentation + template/capture entry points; task
  keys (e.g. TASK-001) are the stable identifiers in UI copy.
