# Stage 3.4.13 — AI Diff & Review System (Implementation Plan)

Status: Implemented against §17 of `docs/plans/stage_3.4.md` (subphase
3.4.13). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one implementation correction: inline block highlighting
is done with real ProseMirror node decorations, not DOM class
patching. DOM patching was built first and proven unreliable in this
editor (the view recreates block nodes during autosave
`setContent`/reconciliation, wiping foreign classes within
milliseconds; a MutationObserver re-apply loop then starved the main
thread and froze the panel — caught by the E2E). Decorations render
from editor state and survive re-renders, so the plan's "rich
decorations are 3.4.18" non-goal moved into this subphase. Requires
`@tiptap/pm` as a direct web dependency (Plugin/DecorationSet).

## 2. Requirements

Per-change accept/reject on AI suggestions with approver gate and
stale-base 409; side-by-side base-vs-proposed compare; inline block
highlighting in the live editor; review history per document.

## 3. Implemented

- **Migration** `20261217160000_stage3413_staged_ops`: nullable
  `opsJson` on staged changes (ops recorded at propose time).
- **API** (`DocumentEditService.applyPartial`): loads the staged
  change + stored ops, re-checks `expectedBaseVersion ===
currentRevision` server-side (409 stale), enforces the same
  approver gate as `ApprovalsService.approve` via new
  `assertApproverForStaged` (requester-only → 403), validates op
  indexes (400 out-of-range), applies only chosen ops through the
  existing `validateOps`/`assembleProposed` path, writes via
  `DocumentsService.updateDocument`, marks the change applied with
  audit `approval.partially_applied` + `document.suggest_edit_partially_applied`
  recording which indexes landed. All three propose sites now store
  ops. `GET /documents/:id/review-history` via new
  `StagedChangesService.listForArtifact` (outsider 404).
- **Editor**: per-op checkboxes + "Accept selected (n)" beside
  Accept-all/Reject; side-by-side Current-vs-Proposed columns
  reconstructed client-side (no second Tiptap instance); inline tint
  via `AiBlockTintExtension` PM decorations (amber modified/insert
  anchor, red delete) driven by `setAiBlockTint` command; Review
  history button/panel listing past suggestions with states.

## 4. Verification

- API `Subphase 3.4.13` test: partial apply lands only the chosen op
  (other block byte-identical), stale base → 409, non-approver →
  403, bad index → 400, review-history lists APPLIED/CANCELLED,
  outsider → 404.
- E2E (`document-quality-review.spec.ts`): suggest on a paragraph →
  tint visible → side-by-side shows both texts → uncheck disables
  Accept selected → re-check + Accept selected → only the checked
  block changed → review history shows APPLIED. Green in the 4/4
  spec run and the 13-test document regression.
