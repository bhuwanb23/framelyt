# 117 — Product Brain Traceability (3.10.18)

## Links

Tasks already carry `sourceLinksJson` with kinds REQUIREMENT / DECISION / MILESTONE / ROADMAP_ITEM (all resolving to `ProductEntity` rows of the matching `type`). 3.10.18 makes the chain readable end-to-end without building Roadmap Studio:

- `resolveSource` handles MILESTONE/ROADMAP_ITEM like REQUIREMENT/DECISION (in-project + type check, 400 otherwise).
- **Fix:** the `POST /tasks/:id/source-links` endpoint previously skipped resolution entirely — it now validates non-MANUAL kinds through `resolveSource` on the task's project, so cross-project links are rejected at link time (400), not just at capture time.

## Trace API

`GET /tasks/:id/trace` → `TaskTrace` (shared schema). Answers the five spec questions deterministically:

| Question                 | Field                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Why does this exist?     | `rationale` (decision payload rationale) + `decision`                                                                               |
| Which requirement?       | `requirement {id,title,statement}` from payloadJson.statement                                                                       |
| Which milestone?         | `milestone {id,title,progress,totalTasks,doneTasks}` — progress = DONE share among non-cancelled tasks linked to the same milestone |
| Completion evidence?     | `verifications {total,passed,pending,failed}` grouped by result                                                                     |
| If delayed, what breaks? | `downstream[]` via shared `downstreamImpact` over BLOCKS edges                                                                      |

Missing/deleted/cross-project links resolve to `null` — the endpoint never errors on absent chain parts (access errors still 404 via `getTask`).

## UI

Editor "Why this exists" panel (`trace-panel`): requirement + statement, decision choice/rationale, milestone with progress %, roadmap item title, verification counts, downstream dependents as buttons that select the task in the editor.

## Gates proven

API `Subphase 3.10.18`: seeded REQUIREMENT + DECISION + MILESTONE entities (direct prisma, 3.10.13 pattern) linked to a task return the full chain — statement, choice, rationale, milestone 1/2 = 0.5 progress (sibling driven to DONE), verification counts 1 passed/1 pending, downstream key; cross-project milestone link → 400; unlinked task → all-null chain with empty downstream; outsider → 404.
