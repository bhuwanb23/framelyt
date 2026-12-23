# 100 — Execution Studio Architecture (3.10.1)

Stage 3.10 batch (3.10.1–3.10.12), Wave A start. Skips 3.8/3.9; nothing depends on Roadmap Studio.

## Audit (blueprint 3.10.1.1)

- **Product Brain**: `TASK` entity type + `taskPayloadSchema` already exist (knowledge-side records). Decision: Execution Studio owns _execution_ tasks natively; brain TASK remains a knowledge record linked via source links — no duplicate task system.
- **Requirements/PRDs/Documents/Canvas/Conversations**: existing artifacts are capture sources for 3.10.4 via generic validated source links.
- **Relationship Engine / Events / Audit / workspace authz**: reused as-is (outsider 404, viewer 403 on mutations, audit on writes).
- **Agent Runtime**: untouched this batch; decomposition (3.10.5) uses the fake-provider preview pattern from canvas 3.6.8.

## Domain boundary (3.10.1.2)

Task Domain owns: task fields/lifecycle, hierarchy (Epic/Task/Subtask), assignment, estimates, dependencies, verification records, activity history. Other domains integrate via the `TaskServiceContract` in shared contracts (create/get/update/transition/archive/history/dependencies) — no direct table access.

Locked rules: native tasks are source of truth (no Jira/Linear sync); **DONE ≠ VERIFIED** tracked separately; parent-child ≠ dependency.

## Contracts shipped

`packages/shared/src/tasks.ts`: enums (kind, status, priority, type, estimate unit, dependency type, verification method/result, source kinds), DTO schemas, create/update/transition/dependency/verification/comment/member-profile/reorder requests, `DEFAULT_TASK_WORKFLOW` + `isValidTransition`, domain event names (`task.created` … `task.commented`), `TaskServiceContract`.

Sanity: `apps/api/src/tasks-contracts.test.ts` (schema defaults + default-workflow validity) green; shared rebuilt.
