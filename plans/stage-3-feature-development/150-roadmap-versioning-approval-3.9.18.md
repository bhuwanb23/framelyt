# Stage 3.9.18 — Roadmap Versioning & Approval (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.9.md` (subphase 3.9.18). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §22's lifecycle (DRAFT→IN_REVIEW→APPROVED→ACTIVE→SUPERSEDED→ARCHIVED), named immutable baselines, version comparison, approval requests, and restore decompose onto existing platforms: payload-carried status (like requirements' lifecycle), RoadmapRevision history (3.9.2), and copy-forward writes with `version:{increment:1}` + fresh revisions. Gate ("approved baselines remain immutable, revisions preserve history") is structural: baselines have no update route, restore never edits the snapshot.

## 2. Design

- **Lifecycle:** `lifecycleStatus` on the roadmap payload (shared enum in core + product-brain payload); new roadmaps start DRAFT at creation; mapper legacy default ACTIVE (entity ARCHIVED→ARCHIVED). `POST roadmaps/:id/lifecycle {action, expectedVersion}` validates against `ROADMAP_LIFECYCLE_TRANSITIONS` (invalid→400, stale version→409), writes revision + audit `roadmap.lifecycle.changed`.
- **Approval requests** (`roadmap_approval_requests`): create (member) → PENDING + DRAFT→IN_REVIEW side-effect; decide (member, not the requester→400; already-decided→409) APPROVED drives IN_REVIEW→APPROVED, REJECTED returns to DRAFT. Agent tool `roadmap.request_review` upgraded from audit-only to this real flow (receipt shape unchanged).
- **Baselines** (`roadmap_baselines`): create (APPROVED/ACTIVE only→409) snapshots roadmap payload + item payloads/statuses + DEPENDS_ON edges + typed links into `snapshotJson`; prior ACTIVE is superseded in the same transaction. DTO exposes metadata only. Diff compares baseline vs current canonical: added/removed (CANCELLED counts as removed) and field-level changed (title + payload fields, dates by day) + dependency add/remove counts.
- **Restore:** copy-forward — roadmap + snapshot items written back via version-checked updates (missing items recreated with their original ids), post-baseline items set CANCELLED, edges/links rebuilt from snapshot; every write creates a revision with `changeReason: baseline-restore:<id>`; baseline row untouched. Audit `roadmap.baseline.restored`.
- **Panel:** status + transition select/apply, approval request/decide buttons, baseline create/list with Diff + Restore.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                                                                                    | Result |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-versioning.spec.ts` (DRAFT start; DRAFT→APPROVED 400; early baseline 409; owner request → self-decide 400 → member2 approve → APPROVED → ACTIVE; baseline v1 (2 items) → rename+add → diff exact (title field from→to, Gamma added) → PATCH baseline 404 → restore (2 updated, 1 cancelled, Alpha version grew, Gamma CANCELLED, diff clean) → baseline v1.1 supersedes v1; panel shows ACTIVE/SUPERSEDED) | pass   |
| Typecheck 21/21; shared/API/web builds; migration applied                                                                                                                                                                                                                                                                                                                                                               | pass   |

## 4. Honest deferrals

Lifecycle is workflow metadata only in v1 — it does not lock editing (writes remain allowed in any state; baseline capture is the only lifecycle-gated action); review comments (§22 Features) land as the 3.9.20 comment threads on approval requests/roadmaps rather than a separate review-comment system; restore does not resurrect hard-deleted rows beyond snapshot items (recreated with original ids only when absent from canonical — items deleted after baseline ARE recreated, but their pre-baseline revisions are not); no baseline→baseline diff (diff is baseline-vs-current only); decider≠requester is the only separation-of-duties rule (no role-based approver lists).
