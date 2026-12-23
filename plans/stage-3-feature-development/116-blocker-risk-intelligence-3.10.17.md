# 116 — Blocker & Risk Intelligence (3.10.17)

## Engine

Pure deterministic `detectRisks(tasks, edges, activities, profiles, sprints, now)` in shared contracts. Every risk carries a stable `riskKey` (`category:subjectId`), severity, explanation with the measured numbers, mitigation, and impacted task ids. Thresholds are exported constants tuned against false alarms:

| Category                | Rule                                                                                                                             | Threshold                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `blocked-dependency`    | Task currently BLOCKED; days = now − start of trailing BLOCKED activity run; impacted = active downstream via `downstreamImpact` | ≥ `RISK_BLOCKED_MIN_DAYS` (2d); HIGH ≥4d, CRITICAL ≥7d |
| `overloaded-assignee`   | `computeWorkloadHours` (READY+IN_PROGRESS) vs member capacity (`loadCapacityInputs` profiles)                                    | workload > capacity; HIGH >1.5×                        |
| `unestimated`           | READY/IN_PROGRESS with null estimate                                                                                             | HIGH for HIGH/CRITICAL priority                        |
| `missing-criteria`      | READY+ with no non-empty acceptance criteria                                                                                     | MEDIUM                                                 |
| `overdue`               | dueDate < now, not DONE/CANCELLED                                                                                                | HIGH for HIGH/CRITICAL priority                        |
| `stale-wip`             | IN_PROGRESS, last activity (or updatedAt) older than `RISK_STALE_WIP_DAYS` (14d)                                                 | MEDIUM                                                 |
| `unassigned`            | HIGH/CRITICAL + READY/IN_PROGRESS + no assignee                                                                                  | HIGH                                                   |
| `sprint-overcommitment` | Σ estimate-hours of sprint (non-cancelled) vs sprint capacityHours                                                               | committed > capacity; HIGH >1.25×                      |
| `epic-dependency`       | EPIC with a leaf descendant blocked ≥ threshold                                                                                  | HIGH when worst block ≥4d                              |

Output sorted severity-desc then riskKey — fully deterministic for a given snapshot.

## API

- `GET /projects/:id/tasks/risks` — live detection merged with persisted `TaskRiskState` (owner/status/note; default OPEN/null). Viewer-readable, outsider 404.
- `PATCH /projects/:id/tasks/risks/:riskKey {ownerId?, status?, note?}` — member+ upsert of review state + `risk.updated` audit. Keys are opaque; state persists as review history even if a risk later stops being detected.

## UI

Risks panel in Execution Studio: severity chip, title, explanation, mitigation, impacted task keys clickable into the editor, acknowledge/resolve controls.

## Gates proven

Unit: spec case (TASK-010 blocked 4 days → exactly one HIGH risk impacting exactly its 3 dependents), sub-threshold (1 day blocked → no alarm), and one-shot detections for overload/overdue/stale/unassigned/unestimated/sprint-overcommit with exact keys + impacted sets. API `Subphase 3.10.17`: backdated blocker seeded via prisma (4d BLOCKED) yields the risk with sorted impacted ids; viewer reads but PATCH → 403; owner PATCH persists owner+ACKNOWLEDGED into subsequent GETs; outsider 404.
