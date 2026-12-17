# Stage 3.4.10 — Evidence & Citation System (Implementation Plan)

Status: Implemented against §14 of `docs/plans/stage_3.4.md`
(subphase 3.4.10). Tracker:
`docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Citations reuse the 3.4.9 `reference` node with
excerpt/sourceVersion attrs (distinguished from plain references by
their presence) — no new tables; the existing SourceReference model
stays the entity-side evidence ledger. "Supported" is deterministic
normalized excerpt matching, explicitly not semantic entailment.

## 2. Requirements

Claims cite sources with excerpt + version + location; validity is
inspectable (supported / unsupported / stale-version / missing);
unsupported statements are identifiable in the editor. Gate: a
reviewer can inspect the source behind any claim and flag
unsupported statements.

## 3. Implemented

- **Contract**: `collectCitations(doc)` (reference nodes carrying
  excerpt and/or sourceVersion), `citationNode(...)` builder,
  `citationResolutionSchema` with status enum.
- **Validity API** `GET /documents/:id/citations`: resolves the
  cited entity (or artifact) inside the document's project.
  Precedence: missing (gone/archived/cross-project) > stale-version
  (cited version ≠ current) > supported (normalized excerpt found in
  entity title+payload, artifact title+revision text, or knowledge
  chunk text for that source — chunk text included so citations
  inserted from search hits validate) > unsupported.
- **Editor**: "Insert citation" prompts a knowledge search
  (`POST /projects/:id/search`), picking a hit inserts a citation
  chip carrying excerpt (≤280 chars), sourceVersion and
  sourceLocation. Citation chips render as quoted source cards.
  An **Evidence** toggle opens a sidebar listing every citation with
  its status and excerpt; clicking an entry scrolls to the block.
  Unsupported/stale citations get warning styling from the
  resolution fetch.

## 4. Verification

- API `it("Subphase 3.4.10: …")`: supported (excerpt in source),
  tampered excerpt → unsupported, cited version 99 → stale-version,
  deleted source → missing, outsider → 404.
- E2E: ingest entity → Insert citation from search → card shows
  excerpt → Evidence sidebar lists it as supported → reload persists.
