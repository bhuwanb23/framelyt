# 186 — Wave 3.13.2: Presentation Data Model (Hybrid)

Status: COMPLETE 2026-12-24. Blueprint §6 (stage_3.13.md lines 249–316).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.2.

## MCP evidence (this wave)

- Serena (`user-serena`): overviews of `DecisionsService`/
  `DecisionsModule`, `parseEntityPayload` body read, diagnostics
  clean after the shared-dist rebuild (stale incremental
  `tsconfig.tsbuildinfo` initially hid new exports from the API —
  deleted + rebuilt; remember this failure mode).
- Headroom: not needed for code-sized payloads this wave.
- RTK: `rtk vitest run` gates; detached logs for builds/typecheck/E2E.

## §1 Verdict

Structured decks/slides persist as hybrid ProductEntity rows:
PRESENTATION payload (lifecycle status, theme/template ids,
ordered `slideIds`) and SLIDE payloads (order cache, layout,
element union, speaker notes, references). Deck mutations are
optimistic-version-checked and write `PresentationRevision`
snapshots (new table mirroring `decision_revisions`); slide
content edits bump slide versions independently.

## §2 Design

- Shared `presentations/deck.ts`: 10-kind discriminated element
  union (TEXT/SHAPE/IMAGE/ICON/CHART/TABLE/DIAGRAM/ROADMAP/METRIC/
  PRODUCT_REFERENCE) on the Wave-1 geometry base; chart
  labels/values alignment refine; `isElementWithinSlide` /
  `findOutOfBoundsElementIds` pure bounds helpers (AI validators in
  Waves 9–10 reuse them); `reorderSlideIds` full-permutation guard.
- Registry: `PRESENTATION`/`SLIDE` added to
  `productEntityTypeSchema` + `entityPayloadSchema` in
  `product-brain.ts`, so strict `parseEntityPayload` covers them.
- API `PresentationsService` + mappers + controller
  (`/projects/:id/presentations`, `/presentations/:id…`,
  `/slides/:slideId…`): create/list/get/update/transition/history,
  slide add/list/get/update/delete/reorder, element
  add/replace/delete. Structural slide ops check the **deck**
  version; content/element ops check the **slide** version.
  `slide.order` is a cache renumbered after delete/reorder.
- Migration `20261224170000_stage3132_presentation_revisions`
  (hand-written SQL, applied; Prisma client regenerated).

## §3 Gates

| Gate                                      | Result                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------- |
| Shared units `presentations.test.ts`      | 12/12 PASS                                                             |
| API units `presentations.mappers.test.ts` | 6/6 PASS                                                               |
| Typecheck (turbo)                         | 21/21                                                                  |
| E2E `presentation-data.spec.ts`           | PASS (CRUD, versions 409, authz 403/404, transitions, history, delete) |
| Serena diagnostics                        | Clean after shared rebuild                                             |

## §4 Deferrals

- Layouts/themes/templates content: Waves 5–7 (fields stubbed).
- Slide `layoutId` is an opaque id until the layout engine lands.
- History endpoint lists snapshots; diff UI is 3.13.18.
