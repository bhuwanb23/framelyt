# Tool Permission Matrix

Source: `apps/api/src/agent/tools.service.ts` (`TOOL_PERMISSIONS`, `AGENT_FORBIDDEN_PERMISSIONS`). Every tool call checks, in order: permission mapping exists, mode allows the tool, project access for the caller, then the target resource.

| Tool                  | Permission                 | ASK | PLAN | AGENT | Target check                                                 |
| --------------------- | -------------------------- | --- | ---- | ----- | ------------------------------------------------------------ |
| workspace.read        | READ                       | yes | yes  | yes   | Caller's workspace role returned                             |
| project.read          | READ                       | yes | yes  | yes   | Project in caller workspace                                  |
| product_entity.search | READ                       | yes | yes  | yes   | Same project, not ARCHIVED                                   |
| product_entity.read   | READ                       | yes | yes  | yes   | Entity in same project or 404                                |
| artifact.read         | READ                       | yes | yes  | yes   | Artifact in same project or 404                              |
| artifact.create_draft | CREATE_DRAFT               | no  | no   | yes   | Forced DRAFT status; ACTIVE never created by tool            |
| artifact.update_draft | EDIT_DRAFT, PROPOSE_CHANGE | no  | no   | yes   | DRAFT artifacts only; stages, never writes; ACTIVE gives 403 |
| knowledge.search      | READ                       | yes | yes  | yes   | Keyword search in same project                               |

## Forbidden for agents (fail closed, 403)

APPROVE_CHANGE, PUBLISH, EXTERNAL_ACCESS. No tool holds these. A tool with no permission mapping is denied.

## Human roles (workspace)

| Action                                      | viewer   | member         | admin                 | owner                 |
| ------------------------------------------- | -------- | -------------- | --------------------- | --------------------- |
| Read project data                           | yes      | yes            | yes                   | yes                   |
| Create/edit entities, artifacts             | no (403) | yes            | yes                   | yes                   |
| Propose approval (create DRAFT)             | no (403) | yes            | yes                   | yes                   |
| Submit own request                          | no       | requester      | requester or approver | requester or approver |
| Approve / reject / apply / request revision | no       | no (403)       | yes                   | yes                   |
| Cancel request                              | no       | requester only | requester only        | requester only        |
| Workspace settings                          | no       | no             | yes                   | yes                   |

Self-approval restrict setting overrides the owner/admin cell for the requester only: 403 until another approver acts or the setting returns to allow.

## Mode failures

- ASK or PLAN with a write tool: run FAILED, error names read-only mode, nothing created (proven in 2.6 and 2.12 tests).
- AGENT editing an ACTIVE artifact: run FAILED with "cannot modify approved", nothing changed (proven in 2.7 and 2.12 tests).
