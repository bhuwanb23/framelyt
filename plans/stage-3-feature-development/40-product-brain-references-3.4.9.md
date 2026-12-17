# Stage 3.4.9 — Product Brain Integration (Implementation Plan)

Status: Implemented against §13 of `docs/plans/stage_3.4.md` (subphase
3.4.9). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with one honest simplification: the entity picker is a
prompt-based search (type query → numbered list → pick), not a rich
dropdown — that polish belongs to 3.4.18. Reference chips are plain
renderHTML atom nodes (not React node views) so they round-trip
through ProseMirror JSON untouched; click-to-open is handled via
editorProps DOM events.

## 2. Requirements

Reference nodes link documents to Product Brain entities; broken
references are detected; referenced entities ground AI actions.
Gate: references resolve to the correct entities; AI runs use
authorized context only.

## 3. Implemented

- **Contract** (`packages/shared/src/documents.ts`): `reference` block
  node attrs {entityId, entityType?, label?}; `collectReferences`,
  `referenceNode(entity)` builder, `proseMirrorNodeText`;
  `documentReferenceResolutionSchema`.
- **Save validation** (DocumentsService): reference nodes without a
  non-empty entityId are rejected (400); embeddedArtifact without
  artifactId likewise (built here, exercised in 3.4.11).
- **API**: `GET /documents/:id/references` → per-node
  {blockId, entityId, label, found, entityType, title, status,
  version}. Entities are looked up scoped to the document's project:
  missing ids AND cross-project ids return `found:false` (no leak).
  Outsider → 404 via the document load.
- **Editor**: "Link entity" toolbar action (prompt search over
  `GET /projects/:id/entities`); `ReferenceNode` Tiptap extension
  renders a chip; unresolved chips get warning styling from the
  resolution fetch (DOM patch by block id, retried, with chip-attr
  fallback); clicking a chip opens the `entity:<id>` tab.
- **Context-aware AI**: suggest-edit and generate-section collect the
  open document's referenced entityIds and pass them as
  `selectedEntityIds` into `ContextService.buildContext`
  (best-effort: context failure never blocks the AI call); the
  grounded context is appended to the model instruction.

## 4. Verification

- API `it("Subphase 3.4.9: …")`: resolved reference carries
  title/type/version; missing and cross-project references return
  found:false with no title leak; save with entity-less reference →
  400; outsider → 404.
- E2E (`document-brain-history.spec.ts`): Link entity → chip visible
  → click opens entity tab → reload chip persists.
