# Stage 3.4.12 — Document Versioning & History (Implementation Plan)

Status: Implemented against §16 of `docs/plans/stage_3.4.md`
(subphase 3.4.12). Tracker:
`docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The only schema change in this whole batch: nullable
`label`/`note` on `artifact_revisions`. One honest omission: the
"AI-applied" badge for revisions produced by approval applies has
no reliable signal in the change records (applies do not stamp
provenance onto the revision), so it is not faked — attribution
shows version, time, and author id instead.

## 2. Requirements

Users can name versions, see who/when, compare any two points in
history at block level, and restore without deleting history.
Gate: previous content restorable with history intact (optimistic
concurrency/409 already from 3.4.3).

## 3. Implemented

- **DB**: migration `20261217150000_stage3412_revision_labels` adds
  nullable `label`/`note` to `artifact_revisions`; deployed to
  dev.db and test.db, columns verified via sqlite3.
- **API**: `PATCH /documents/:id/versions/:version/label`
  {label?, note?} (member+; viewer → 403, outsider → 404, unknown
  version → 404). `ArtifactRevisionDto` gains additive label/note
  (null on pre-existing rows).
- **Compare**: shared `diffProseMirrorBlocks(before, after)` →
  added/removed/modified per block keyed by attrs.id (id-less blocks
  matched by position); the dialog diffs client-side against the
  already-fetched revision payloads — no new endpoint.
- **UI**: history dialog is now a timeline — version, time, author,
  label badge + note, and per-row Compare / Name… / Restore actions;
  compare renders a color-coded block diff (added green / removed
  red / modified with before → after) under the list.
- **Bug fixed en route**: the web restore call omitted the required
  `expectedVersion`, so UI restore would have 400'd — now sent.

## 4. Verification

- API `it("Subphase 3.4.12: …")`: label/note round-trip through the
  versions list, viewer 403, outsider 404, unknown version 404,
  restore after labeling is copy-forward (new v3, labeled v1 intact).
- E2E: name v1 → label badge visible → Compare shows the modified
  block ("Alpha body" → "Beta body") → reopen history, label
  persists → Restore returns "Alpha body" to the editor.
- Batch regression: full API suite **49/49**; all six document E2E
  specs green (editor, workspace, templates, generation,
  inline-ai-edit, brain-history — 9 tests); shared/api lint clean,
  web src lint 0 errors (8 baseline warnings).
- Note: Playwright's API server now runs with raised
  RATE_LIMIT_MAX/AUTH_RATE_LIMIT_MAX env (test-only) because the
  per-IP bucket (300/min) 429s the multi-user IDE boot flow on
  loopback; product defaults unchanged.
