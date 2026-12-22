# 104 — AI Task Decomposition (3.10.5)

## Flow (preview-first, canvas 3.6.8 pattern)

- `POST /projects/:projectId/tasks/decompose-preview`: resolves + validates the source requirement in-project, asks the gateway with marker `TASK_DECOMPOSITION_JSON_REQUEST`, then runs pure server validation. **Persists nothing.**
- `POST /projects/:projectId/tasks/decompose`: confirm the accepted subset; server re-validates (schema strips unknown fields), skips duplicates, creates linked tasks, returns `{created, skippedDuplicates}`.

## Fake provider

Deterministic handler in ai-core: password-reset text maps to the blueprint's 9-task breakdown (+1 suggested). Deliberately invents an `assigneeId` + `dueDate` on the first proposal and echoes the requirement title as a task — bait proving the server strips/marks it.

## Pure validation (`validateTaskDecomposition`, shared)

Invented owner/deadline fields removed with explanatory notes; missing/uncertain estimates flagged (`uncertainEstimate`); duplicates against open tasks (normalized title + source overlap) marked `duplicateOfKey`; required vs suggested preserved; missing verification work surfaced as an assumption.

## Gates proven

Unit: stripping/uncertainty/duplicate/required + missing-verification assumption (tasks-contracts 4/4). API `Subphase 3.10.5`: preview marks TASK-001 duplicate + owner/deadline notes, task count unchanged after preview, confirm creates linked tasks all with `assigneeId=null, dueDate=null`, viewer preview 403.
