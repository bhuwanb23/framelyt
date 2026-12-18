# Stage 3.4.16 — Comments & Review Workflows (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.4.md` (subphase
3.4.16). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound (locked decision (b): minimal notifications — audit events
only, no Notification model). One numbering note: the plan named
the comments migration `20261217160000_...`, but that slot was taken
by 3.4.13's staged-ops migration, so comments landed as
`20261217162000_stage3416_document_comments`. No functional
difference.

## 2. Requirements

Threaded comments anchored to blocks with @-mentions parsed,
resolve/reopen with author-or-owner/admin authority, comments panel
UI, and the `CHANGES_REQUESTED` review state riding the existing
document status PATCH.

## 3. Implemented

- **Migration** `20261217162000_stage3416_document_comments`:
  `DocumentComment` {artifactId FK cascade, blockId?, parentId?
  self-relation cascade, authorId FK cascade, body, mentionsJson,
  resolvedAt?, resolvedById? FK set-null, timestamps} (dev+test
  deployed, generated).
- **Shared**: `CHANGES_REQUESTED` added to `documentStatusSchema`
  (maps to artifact ACTIVE via the existing derivation);
  comment DTO + create/reply/resolve request schemas. Flat DTO
  list; the client threads by parentId.
- **API** (`DocumentCommentsService`): create (member+; blockId
  anchor; mentions parsed `/@([\w.\-]+(?:@[\w.\-]+)?)/g` deduped into
  mentionsJson), list (any project-access role, threaded, asc),
  reply (re-anchored to thread root, inherits blockId), resolve
  toggle (author or owner/admin, else 403). Audit events
  `document.comment`, `document.comment_reply`,
  `document.comment_resolved`, `document.comment_reopened`.
  Review-state transitions ride the existing
  `PATCH /documents/:id {status}` (member+): DRAFT → IN_REVIEW →
  APPROVED/PUBLISHED or CHANGES_REQUESTED → IN_REVIEW.
- **Editor**: Comments (n) button with live count; panel with
  new-comment input, "Comment on selection" anchoring
  `selectedBlockIds(editor)[0]`, threads showing author/time/body,
  Go-to-block scroll, inline replies, Resolve/Reopen, resolved
  strikethrough.

## 4. Verification

- API `Subphase 3.4.16` test: comment with mention + block anchor,
  member threaded reply (parentId + blockId inherited), member
  resolving another's comment → 403, owner resolve/reopen
  round-trip, viewer comment → 403, outsider list → 404,
  DRAFT→IN_REVIEW→CHANGES_REQUESTED via document PATCH, comments
  survive copy-forward restore.
- E2E: comment on selection → reply → resolve → reload: count,
  thread and resolution persist. Green in the 4/4 spec run.
- **Full regression at 3.4.16 close**: API suite **53/53**; all
  seven document E2E specs green (**13/13**); shared/api lint
  clean, web `eslint src` 0 errors (8-warning baseline), `tsc
--noEmit` clean per package. Two harness adjustments were needed
  for the suite to pass on this machine and are test-only:
  (1) the in-test IP rate-limit middleware ceiling was raised
  (1000/min → 100000) because the warm 53-test suite self-429ed its
  late tests — production limits in `main.ts` are untouched and the
  3.2.14 429 assertions exercise app-level limiters; (2) one run
  flaked on 3.2.14's default 5s timeout (5007ms) under load — it
  passes within budget in the final 53/53 run.
