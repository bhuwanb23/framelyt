# 189 — Wave 3.13.5: Layout & Composition Engine

Status: COMPLETE 2026-12-24. Blueprint §6–§7 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.5.

## MCP evidence (this wave)

- Serena (`user-serena`): `slidePayloadSchema` / `updateSlideInputSchema`
  bodies read before designing (layoutId stays a free string in
  stored payloads; the layout enum is additive); diagnostics clean
  `{}` on layouts.ts, slide-editor.tsx, presentations-workspace.tsx,
  slide-renderer.tsx.
- Headroom: not needed (layout fixture dumps stayed unit-local).
- RTK: `rtk vitest run` collapsed shared suite output; detached
  typecheck/E2E logs under `brag-output/work/req313-w5*.log`.

## §1 Verdict

Slides can be composed from named layouts: applying a layout
re-slots existing elements by role (title candidate, text,
media/metric/roadmap), fills empty text slots with deterministic
placeholders, keeps overflow elements clamped in bounds, and
persists as one version-checked slide update. The stage shows
dashed region guides for the applied layout.

## §2 Design

- `packages/shared/src/presentations/layouts.ts`: 8 layouts
  (TITLE, TITLE_CONTENT, TWO_COLUMN, AGENDA, METRICS, ROADMAP,
  QUOTE, CLOSING) as zod-validated region sets over 1280×720;
  `getPresentationLayout`, `isPresentationLayoutId`, and pure
  `applyLayout(slide, layoutId)` (title candidate = largest-font
  TEXT else first TEXT → primary slot; TEXT → text slots;
  non-TEXT → media/metric/roadmap slots; leftovers fill remaining
  slots then keep clamped positions; empty text slots get
  `layout-<id>-<slotId>` placeholders). Element ids/content/styles
  preserved; only geometry changes. Barrel-exported via
  `presentations.ts` with no collisions (verified by shared build).
- UI: "Slide layout" picker in the stage toolbar (Freeform +
  8 layouts) in `slide-editor.tsx`; workspace `onApplyLayout`
  runs `applyLayout` over current draft elements and persists
  via `updateSlide {layoutId, elements, expectedVersion}`
  (Freeform clears layoutId only). `SlideRenderer` gained an
  optional `guides` prop rendering dashed, pointer-transparent
  region boxes behind elements.

## §3 Gates

| Gate                                                      | Result                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                      | PASS 17/17 (5 new layout fixtures: schema/canvas fit, title+content preservation, placeholders, metric routing, overflow clamp) |
| Shared build                                              | PASS                                                                                                                            |
| Web build + typecheck (turbo)                             | PASS, 21/21                                                                                                                     |
| E2E `presentation-layout.spec.ts`                         | PASS (apply TWO_COLUMN: title/body slotted, placeholder created, guides=3, bounds hold; switch AGENDA guides=2)                 |
| E2E `presentation-editor.spec.ts`                         | PASS (regression)                                                                                                               |
| Serena diagnostics (layouts, editor, workspace, renderer) | Clean `{}`                                                                                                                      |

## §4 Deferrals

- Themes (renderer style tokens): Wave 6 (3.13.6).
- Templates consume layouts: Wave 7 (3.13.7).
- Slot-aware AI generation validation: Wave 9 (3.13.9).
