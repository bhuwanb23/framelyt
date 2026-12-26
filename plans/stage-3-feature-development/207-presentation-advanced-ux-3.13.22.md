# 207 — Wave 3.13.22: Advanced UX

Status: COMPLETE 2026-12-26. Blueprint §26 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.22.

## MCP evidence (this wave)

- Serena (`user-serena`): symbols overviews of slide-editor and
  workspace before reads; diagnostics clean `{}` on workspace,
  mappers, source preview (one unused-param hint on the new
  onMoveEnd fixed by `_elementId` rename).
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed (shared PASS 73, API PASS 31);
  detached logs `brag-output/work/w22-*.log`.

## §1 Verdict

The editor gained the full advanced-UX slice, all working
against the real APIs: drags snap to an 8px grid and to sibling
alignment lines (pink guides render live), arrow-key nudges
(Shift = x10), Ctrl+D duplicate, Delete, and Ctrl+Z element-op
undo through a 50-deep history stack; grouped elements (new
additive `groupId`) drag/nudge/delete together; the layer panel
reorders z-order and creates groups from checkbox selections;
slide search filters the navigator by element text; slides
reorder via HTML5 drag-and-drop; focus mode collapses both side
columns; Ctrl/Cmd+K opens an AI command palette that runs
through the existing AI slide-edit endpoint; the Agent
Operations feed marks AI-origin audit entries; and converted
decks get a split-screen source-document preview. Shortcut
handling is busy-guarded so a keystroke can never persist with
a stale slide version (found by the E2E, fixed in-app).

## §2 Design

- Shared `presentations/ux.ts`: `snapToSlideGrid` (8px),
  `computeAlignmentSnap` (edge/center lines, 6px threshold,
  returns guides), `slideGroupMemberIds`, `moveElementWithGroup`
  (delta move, clamped). Additive `groupId` on
  `slideElementBaseSchema`; `sourceDocumentId` mirrored onto
  `presentationDtoSchema` + API mapper for the preview.
- Web: `SlideRenderer.alignGuides` (absolute pink lines);
  stage passthrough in `slide-editor.tsx`; workspace owns snap
  math in `onMoveElement`, whole-array persistence
  (`persistElements`) for group/layer/undo ops, history stack,
  window keydown shortcuts (typing/presenting/palette/busy
  guards), slide search filter, ref-synchronous DnD drop
  (dragstart setState races the drop otherwise).
- New panels: `layer-panel.tsx`, `ops-feed-panel.tsx`,
  `command-palette.tsx`, `source-preview.tsx` (resolves the
  Document-row id to artifactId via the project list, extracts
  text with shared `extractProseMirrorText`).

## §3 Gates

| Gate               | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units       | 73/73 pass (groupId additive, snap/alignment/group helpers)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| API scoped units   | 31/31 pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Typecheck          | 21/21 turbo tasks pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Serena diagnostics | `{}` on all touched files                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| E2E                | `presentation-advanced.spec.ts` pass: drag snaps x%8==0, nudge +1/+10, group via layer checkboxes, group nudge moves both, layer reorder changes array order, Delete removes group, Ctrl+Z restores, Ctrl+D duplicates, search filters to 1 of 2, DnD swaps slide order (API-verified), focus mode hides columns, palette applies edit + closes, ops feed lists presentation.created, source preview shows converted doc text. Regression: presentation-editor + presentation-edit pass |

## §4 Deferrals

- Ops feed has no cancel: AI operations in this studio are
  synchronous request/response, so nothing is ever in flight
  to cancel; the feed is a transparency surface (recorded in
  the panel copy).
- No multi-select canvas marquee; grouping is layer-panel
  checkbox based. Rotation/resize handles remain out of scope.
- Alignment snapping is edge/center lines only (no spacing
  distribution guides).
