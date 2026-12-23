# 123 — End-to-End Validation (Stage 3.10.24)

Status: **Complete** (API journey + Playwright journey green over the quality fixture).

## Quality fixture (deterministic, seeded in-test)

200 task rows in a fresh project: **40 EPICs, 60 TASKs, 100 SUBTASKs** (subtasks parented to tasks, tasks to epics), **80 BLOCKS dependencies** (deterministic chain over the task/subtask pool), **10 sprints** (PLANNED/COMPLETED mix; journey creates its own ACTIVE sprint since only one may be active). Statuses rotate BACKLOG→DONE; ids/keys are stamp-prefixed (`q4-<stamp>-…`) so reruns never collide. Counts asserted via Prisma before the journey runs.

## API journey (`Subphase 3.10.24`, all 14 spec steps)

1. **Workspace + approved requirement** seeded (`social login via Google OAuth` statement).
2. **Decompose preview** — ≥3 structured proposals, notes flag no invented owner; preview persists nothing (count stays 200).
3. **Confirm subset (3)** — persistent keys, `assigneeId`/`dueDate` null, REQUIREMENT source link present.
4. **Organize** — EPIC + parented TASKs + SUBTASK; `?parentId=` list returns the 2 children.
5. **Assign** member (PATCH with version) — assignee persists.
6. **Plan sprint** — create + start + attach tasks; agent `task.prepare_sprint` PLAN returns `applied: false` and persists no sprint.
7. **Execute** — READY → IN_PROGRESS (after firming criteria + estimate per the DoR gate).
8. **Block** — BLOCKS dependency + BLOCKED blocker; `advisoryBlocked` names the downstream; aged blocker (synthetic −5d/−4d activities, mirrors 3.10.17) fires `blocked-dependency` risk; risk ownership PATCH notifies the member (`risk.detected`, entity = riskKey).
9. **Verify** — PASSED verification with evidence + reviewer; task `verified: true`.
10. **Change requirement** — statement swaps `social login` → `email`; PENDING impact lists both anchor tasks as direct, the sprinted one in `activeSprintTaskIds`; titles/status/sprint membership untouched pre-approval (no auto-cancel).
11. **Approve subset** — title change applies (`Email OAuth button`); unselected task untouched; impact `APPLIED`.
12. **Report** — sprint burndown series (≥3 points) + weekly report summary/risks composed.
13. **Export** — CSV contains the task key, revised title, and assignee id.
14. **Security** — outsider reads/export → 404; response body contains no task data.

## Playwright journey (`tests/e2e/saas-crm-mvp.spec.ts`, passes in ~3.2m)

UI mirror of the arc: quick-create two tasks → refine both in the editor → lifecycle to IN_PROGRESS → seed Brain requirement via in-page fetch → decompose preview/confirm in the studio → create + start sprint, attach via `editor-sprint` → BLOCKED_BY dependency with advisory surfacing after blocking → IN_REVIEW + PASSED verification (retry-loop) → Plan B panels attached (risks/notifications/io) → CSV download asserted (`tasks.csv`, contains TASK-001 + title) → outsider second-context session gets 404 on the task. Helpers use bounded per-attempt action timeouts so editor remounts retry instead of parking (lesson from first runs).

## Notes / decisions

- Statement-change step uses a token **swap** (`social login` → `email`): the impact analyzer proposes title replacements only when an added term exists (pure removal yields direct impacts with no proposed changes) — matches the 3.10.19 mechanics.
- Fixture sprints are PLANNED/COMPLETED only: sprint start conflicts (409) if another sprint is ACTIVE.
- Decomposed tasks land with empty acceptance criteria and may lack firm estimates; the journey firms both before READY (Definition-of-Ready gate).

## Out of scope (unchanged)

Load/perf re-validation (3.10.23), Roadmap Studio surfaces, cross-browser matrix.
