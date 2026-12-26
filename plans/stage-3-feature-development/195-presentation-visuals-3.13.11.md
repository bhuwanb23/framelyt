# 195 — Wave 3.13.11: Visual Assets & Diagrams

Status: COMPLETE 2026-12-26. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.11.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on
  presentations-visuals.service.ts, visual-element-renderers.tsx,
  slide-renderer.tsx (after exhaustive-switch fix), slide-editor.tsx,
  presentations-workspace.tsx. Graph layout audit: ELK/ReactFlow
  `layoutFlowNodes` is async + ReactFlow-bound — not reusable for
  synchronous slide rendering; local layered layout used instead
  (plan-sanctioned fallback).
- Headroom (`user-headroom`): `headroom_stats` callable at wave
  boundary — 0 compressions this wave (visual payloads small; raw
  logs stayed on bounded detached slices). Proxy-unreachable warning
  is the known cosmetic stdio artifact.
- RTK: `rtk vitest run` collapsed unit output (shared PASS 42,
  API PASS 18); detached logs under `brag-output/work/req313-w11*.log`.

## §1 Verdict

All ten slide element kinds now render for real. CHART (bar/line/
pie SVG), TABLE, and DIAGRAM (layered SVG) render their inline
payloads client-side; ROADMAP, METRIC, and PRODUCT_REFERENCE stay
lean bindings resolved live by a server read-model, so values are
always current and broken links degrade to placeholders instead of
crashing the stage.

## §2 Design

- Shared `presentations/visuals.ts`: strict `visualResolutionSchema`
  (`ok`/`missing`, optional title/value/items) +
  `slideVisualsResponseSchema`; exported via the presentations
  barrel. Binding completeness (metricKey, roadmapId, entityType)
  is enforced by the existing discriminated element union.
- API `PresentationsVisualsService` (viewer-level read, mirrors
  getSlide): `GET /presentations/:id/slides/:slideId/visuals`.
  ROADMAP → same-project ROADMAP row + its ROADMAP_ITEM strip
  (payload roadmapId filter, ≤24, title/status); METRIC →
  payload[metricKey] (number/string/bool) with `version` →
  entity.version and `status` → row.status fallbacks; PRODUCT_REFERENCE
  → title when the entity type matches the binding. Wrong-project,
  deleted, or type-mismatched bindings report `missing`.
- Web `visual-element-renderers.tsx`: ChartVisual (bar rects,
  line polyline+points, pie wedges in a stretched viewBox, labels
  row), TableVisual (headers/rows, theme surface/border),
  DiagramVisual + pure `layoutDiagramNodes` (longest-path depth
  levels, input order within level, centered rows, cycle-bounded
  relaxation, arrowhead markers), RoadmapVisual (milestone strip),
  MetricVisual (big value + label), ProductReferenceVisual (typed
  card), and shared MissingVisual placeholders (`visual-missing`).
- Renderer: `visuals` prop keyed by element id; workspace fetches
  resolutions for the selected slide only (effect keyed by deck,
  slide, slide version; errors degrade to placeholders) and threads
  them through SlideEditorStage. Thumbnails keep pending
  placeholders — bounded cost.
- The element switch is now exhaustive; the `default:` case casts
  through `unknown` so future union additions degrade gracefully.

## §3 Gates

| Gate                                                                 | Result                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared units `presentations.test.ts`                                 | PASS 42/42 (4 visual-binding fixtures: bound kinds parse, incomplete bindings rejected, chart alignment + diagram nodes, strict resolution response)                                                         |
| API units (`src/presentations`)                                      | PASS 18/18                                                                                                                                                                                                   |
| Shared + API + web builds                                            | PASS                                                                                                                                                                                                         |
| Typecheck (turbo)                                                    | 21/21                                                                                                                                                                                                        |
| E2E `presentation-visuals.spec.ts`                                   | PASS (read-model: roadmap items, metric version value, reference title, 2× missing; stage: chart svg rects, diagram labels, table cell, roadmap strip, metric label, reference card, 2 missing placeholders) |
| E2E `presentation-editor.spec.ts` + `presentation-generate.spec.ts`  | PASS (regression after renderer switch extension)                                                                                                                                                            |
| Serena diagnostics (service, renderers, renderer, editor, workspace) | Clean `{}`                                                                                                                                                                                                   |

## §4 Deferrals

- Evidence management (attach/remove references, freshness badges):
  Wave 12 (3.13.12). Stale detection proper: 3.13.17.
- IMAGE upload/asset pipeline and richer icon sets: existing
  attachment path / 3.13.22 advanced UX (IMAGE/ICON already render).
- Thumbnail live resolutions (stage-only today, by design).
