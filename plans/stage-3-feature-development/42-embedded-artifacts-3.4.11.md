# Stage 3.4.11 — Embedded Product Artifacts (Implementation Plan)

Status: Implemented against §15 of `docs/plans/stage_3.4.md`
(subphase 3.4.11). Tracker:
`docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with the plan's own allowed fallback taken: embeds resolve
**artifacts only** (entity embeds deferred — the entity shape does
not carry artifact versions/titles cleanly enough to be honest).
No content is ever copied into the host document; the card is
resolution-driven.

## 2. Requirements

Documents embed live or version-pinned artifacts; updates, deletion,
and permission changes are handled visibly. Gate: an embed stays
connected; outdated/missing/forbidden states are explicit.

## 3. Implemented

- **Contract**: `embeddedArtifact` node attrs {artifactId,
  pinnedVersion (null = live), label?}; `collectEmbeds`,
  `embedNode(...)`, `embedResolutionSchema` with state enum.
- **Resolution API** `GET /documents/:id/embeds`: per embed
  {blockId, artifactId, pinnedVersion, currentVersion, title,
  artifactType, status, state} where state ∈ live (unpinned) |
  pinned-current | outdated (pin < current) | missing | forbidden
  (artifact exists in another project — title/version withheld).
- **Editor**: "Insert embed" prompts an artifact search + optional
  pin version; `EmbeddedArtifactNode` renders a preview card
  (title · live/vN); the resolution fetch paints an "Update
  available" badge on outdated pins and broken styling on
  missing/forbidden cards; clicking a card opens the artifact tab.

## 4. Verification

- API `it("Subphase 3.4.11: …")`: all five states in one document,
  outsider → 404, forbidden embeds leak no title.
- E2E: seeded pinned embed → source bumped via API → card shows
  "Update available" → click opens the source artifact at v2.
