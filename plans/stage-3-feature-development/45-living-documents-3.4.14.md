# Stage 3.4.14 — Living Documents Engine (Implementation Plan)

Status: Implemented against §18 of `docs/plans/stage_3.4.md` (subphase
3.4.14). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound as written (locked decision (a): stamp `entityVersion` on
save, no migration). One real bug was caught by the E2E and fixed in
the fake provider: `estimateText` in `packages/ai-core` kept only
the text after the last `User request:\n` tail (from grounded
`buildContext` output), dropping the `Selected block ids:` line
whenever a document contained references — so draft-corrections
(and any suggest-edit on a referencing doc) failed with
`Edit targets unknown block "unknown-block"` under the test
provider. Real providers see the full prompt and were unaffected.
The tail-extraction is now skipped for structured marker prompts
(`DOCUMENT_EDIT_JSON_REQUEST`, `QUALITY_JSON_REQUEST`); the editor
surfaced no error because the AI panel stays closed when
draft-corrections throws before opening it.

## 2. Requirements

Stamp entity baselines on save; deterministic impact scan
(current/stale/missing/unknown per reference/citation/embed);
"Check for updates" panel; "Draft corrections" through the existing
suggest-edit approval pipeline for stale blocks only.

## 3. Implemented

- **Stamping** (`DocumentsService.stampEntityVersions`): on document
  create/update, non-citation reference nodes get
  `attrs.entityVersion` from the in-project entity's current
  version, inside the same revision write (no extra revisions).
  Shared `ReferenceInfo.entityVersion: number | null`; the editor's
  `ReferenceNode` Tiptap schema carries the attr so loads don't drop
  it. Unstamped legacy references report `unknown`, never fake-stale.
- **Scan** `GET /documents/:id/impact`: per reference (baseline
  `entityVersion`), citation (`sourceVersion`), embed
  (`pinnedVersion`; null = live/current): {blockId, kind, title,
  refId, baselineVersion, currentVersion, state
  current|stale|missing|unknown}. Archived entity → missing;
  cross-project embed → unknown with title withheld. No AI in the
  trigger path.
- **Editor**: "Check for updates" → Document updates region listing
  stale entries with versions (click scrolls to block); "Draft
  corrections" sends only stale non-embed blockIds + changed-entity
  context through the existing suggest-edit pipeline (grounded via
  `selectedEntityIds`) into the normal review/approval panel.

## 4. Verification

- API `Subphase 3.4.14` test: stamp on create (`"entityVersion":1`
  in stored content), entity bump v1→v2 flags only the linked block
  stale (stable ref current, archived entity missing, unstamped
  citation unknown, plain paragraphs have no entries), outsider 404,
  plus the draft-corrections suggest-edit staging a suggestion
  anchored on the stale reference block (the regression test for
  the ai-core fix).
- E2E: seed doc + requirement → bump requirement via API → impact
  panel flags the section stale with the entity title → Draft
  corrections opens the AI suggestion panel. Green in the 4/4 spec
  run and the 13-test document regression.
