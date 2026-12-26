# 204 — Wave 3.13.19: Review, Comments & Collaboration

Status: COMPLETE 2026-12-26. Blueprint §23 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.19.

## MCP evidence (this wave)

- Serena (`user-serena`): decisions-comments service bodies
  (resolveMentions/createComment/loadDecision/CRUD) read before
  mirroring; diagnostics clean `{}` on comments service, panel,
  controller.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed (shared PASS 65, API PASS 31);
  detached logs `brag-output/work/w19-*.log`.

## §1 Verdict

Review is a workflow, not a chat: comments anchor to a slide
and optionally an element (both validated against the live
deck), thread exactly one level deep, resolve mentions only
to real workspace members, and leave an audit trail.
Request-review reuses the deck lifecycle (`submit` ->
IN_REVIEW) instead of inventing a parallel state machine.
No realtime co-editing, per the approved scope.

## §2 Design

- Shared `presentations/comments.ts`: comment DTO (anchors,
  mentions, parentId, resolve state), create input (optional
  slide/element/parent), update input, resolve input, activity
  entry. Mention extraction reuses the decisions
  `extractMentionHandles` pure helper.
- Migration `20261226140000_stage31319_presentation_comments`
  (+ Prisma model with presentation/project/author relations
  and both back-relations; deployed, client regenerated).
- API `PresentationsCommentsService` mirrors
  DecisionsCommentsService: `createComment` (member; slide must
  belong to the deck, element must exist on it, parent must be
  a root reply inherits anchors), `listComments` (viewer),
  `updateComment`/`deleteComment` (author-only, 403),
  `resolveComment` (any member; sets/clears
  resolvedAt+resolvedById), `getActivity` (audit trail, latest
  100). Mutations audit `presentation.commented` /
  `.comment.updated` / `.comment.resolved` /
  `.comment.deleted`. Routes under
  `/presentations/:id/comments` (+ `:commentId/resolve`,
  `/activity`). Task notifications intentionally not wired
  (audit trail only — see deferrals).
- Web `comments-panel.tsx`: threaded list with slide-jump
  buttons, composer (attach-to-selected-slide toggle, reply
  mode), resolve/reopen, activity trail, Request review button
  (enabled only in DRAFT; calls the existing transition API).

## §3 Gates

| Gate                                 | Result                                                                                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts` | PASS 65/65 (2 comments fixtures: DTO shape, strict create/resolve inputs)                                                                                      |
| API units (`src/presentations`)      | PASS 31/31                                                                                                                                                     |
| Typecheck (turbo)                    | 21/21                                                                                                                                                          |
| E2E `presentation-review.spec.ts`    | PASS (member mention resolves, anchor 400s, one-level thread, author 403, resolve/reopen, outsider denied, activity actions, submit->IN_REVIEW, UI post+reply) |
| Serena diagnostics (3 files)         | Clean `{}`                                                                                                                                                     |

## §4 Deferrals

- Task-inbox notifications for mentions/comments (decisions
  wires TasksService; presentations currently audit-only) —
  candidate for the hardening wave (3.13.23) if inbox parity
  is wanted.
- Element-level anchoring in the UI composer (API supports and
  validates elementId; the panel anchors to the selected slide
  only) — advanced UX (3.13.22).
- Edit/delete affordances in the panel (API enforces author
  scope; UI surfaces create/reply/resolve only).
