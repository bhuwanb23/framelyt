# Stage 3.4.7 — Inline AI Editing (Implementation Plan)

Status: Implemented against §11 of `docs/plans/stage_3.4.md` (subphase
3.4.7). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Key simplification found in implementation: suggestions are
staged as the _full assembled document_ (`proposedContent`), because
the existing approvals apply path writes content through
`ArtifactsService` — so Accept reuses untouched governance
(owner/admin approver, self-approval setting, base-version check)
instead of a parallel apply path.

## 2. Requirements

Select text → Rewrite/Expand/Shorten/Clarify/Critique/Summarize/
Translate/Examples/Acceptance criteria/Assumptions/Technical
precision/Audience rewrite. Structured ops anchored by block ids +
revisions, not unrestricted HTML. Review: Accept/Reject/Regenerate/
Edit suggestion/View difference. Gate: edit modifies only selected
content after approval, formatting preserved.

## 3. Implemented

- **Shared** (`packages/shared/src/documents.ts`): recursive
  `proseMirrorNodeSchema`, `documentEditOpSchema` discriminated union
  (replace_block/insert_after/delete_block), 12-action enum,
  suggest/revise request + result DTOs (op before/after texts).
- **Server** `DocumentEditService`: loads doc, 409 on stale
  baseRevision, extracts selected blocks by id, `generateStructured`
  → ops validated to target only selected blocks (unknown/outside →
  400), assembled proposed doc validated (block ids, size cap) and
  staged via `StagedChangesService.proposeEdit` — no direct write.
  Revise supersedes: cancels old suggestion (requester), re-stages
  edited ops. Fake provider marker `DOCUMENT_EDIT_JSON_REQUEST`
  echoes the first listed block id.
- **Pipeline gap fixed:** added `cancelByStaged` (approvals) +
  `StagedChangesService.cancel` + `POST /staged-changes/:id/cancel`
  so requesters can withdraw/supersede their own suggestions (reject
  is approver-only by design and stays that way).
- **Editor:** bubble toolbar "Ask AI" + bottom "Ask AI" button open
  the review panel (action select, instruction, ops list with
  before/after, editable suggestion text). Accept → staged approve →
  editor reloads; Reject → cancel; Regenerate → cancel + re-suggest;
  Save edited → revise endpoint. Accept blocked while local edits
  are unsaved (dirty guard with clear error).
- **Web/API wiring:** `POST /documents/:id/suggest-edit`,
  `POST /documents/:id/suggest-edit/revise`; DocumentsModule imports
  AgentModule for StagedChangesService.

## 4. Verification

- API `it("Subphase 3.4.7: …")` green (fake provider): ops anchored
  to p1 only with correct before/after text; document unchanged
  while staged; stale baseRevision 409; owner approve applies
  revision 2 with only p1 changed (p2 intact); revise supersedes
  (old staged no longer PENDING, new afterText = edited text);
  requester cancel works; viewer 403, outsider 404.
- E2E `document-inline-ai-edit.spec.ts` green (serial): select
  paragraph line → bubble Ask AI → panel shows suggestion →
  Accept → editor shows rewritten block, heading + untouched
  paragraph intact.
- Typecheck + lint clean (web source 0/8 baseline; API clean).
  Governance note: Accept follows existing approver rules
  (owner/admin; self-approval setting may require a second person).
