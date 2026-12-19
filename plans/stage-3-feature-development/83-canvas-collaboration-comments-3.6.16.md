# Stage 3.6.16 — Collaboration & Comments (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.6.md` (subphase 3.6.16), lean-complete per locked decision (threaded comments + activity feed; live co-editing is out of scope). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's review need is met with anchored, threaded comments rather than presence/co-editing machinery, which the stage never budgeted for. Anchoring is by element id validated at write time, so a comment can never silently point at an element that is not on the canvas.

## 2. Design

- **Model** (`CanvasComment`, migration `20261219090100_stage3616_canvas_comments`): `canvasId` FK with cascade delete, nullable `elementId` (canvas-level comments allowed), `parentId` self-relation for threads, `authorId`, `mentionsJson`, `resolvedAt`/`resolvedById`.
- **Migration incident (recorded honestly):** the original SQL referenced table `"user"` instead of `"users"` (`User @@map` is `users`) — the same defect class as 3.6.19. It was fixed in place in the unshipped migration files before release and the dev.db comment tables were rebuilt; no shipped migration carries the wrong name.
- **API** (`canvas-comments.service.ts`): threaded list with resolved `elementLabel` per anchor; create validates the anchor element exists on the stored document (unknown id → 400); replies inherit the parent's anchor; resolve/reopen stamp `resolvedAt`/`resolvedById`; the Activity tab is built from `AuditEvent` rows with `entity='canvas'`. All writes sit behind the member-write gate (viewer 403, outsider 404 — see 3.6.21).
- **Web** (`canvas-comments-panel.tsx`): Comments/Activity tabs, show-resolved toggle, anchor labels, reply/resolve/reopen actions.

## 3. Tests and gate

- **Unit/API:** `canvas-comments.service.test.ts` — 4 tests (threaded list with element labels, create rejects unknown element anchor, reply inherits anchor, resolve/reopen stamps + member gate).
- **E2E:** `tests/e2e/canvas-comments.spec.ts` (comment anchored to an element, reply thread, resolve, activity entry visible).

Gate (blueprint §20): a reviewer can comment on a specific element, thread a reply, and resolve it, with the conversation visible in the canvas sidebar — proven above.

## 4. Honest deferrals

No real-time co-editing, presence, or live comment sync (refresh-on-open only); mentions are stored (`mentionsJson`) but no notification delivery is wired. Comments do not survive element deletion as orphan anchors — the label resolution falls back gracefully, but there is no tombstone/retarget flow. No per-comment edit history.
