# 205 — Wave 3.13.20: Full Export Stack

Status: COMPLETE 2026-12-26. Blueprint §24 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.20.

## MCP evidence (this wave)

- Serena (`user-serena`): themes/deck overviews, targeted
  schema reads; diagnostics clean `{}` on export service,
  renderer, panel.
- Context7: pptxgenjs v4 API verified before writing
  renderers (string chart/shape names, `write({outputType:
"nodebuffer"})` — the first typecheck pass caught the v3
  `pptx.charts.*` shape and the TableCell object requirement).
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed (shared PASS 67, API PASS
  31); detached logs `brag-output/work/w20-*.log`. A direct
  renderer smoke script (`w20-render-smoke.mjs`, incl. PPTX
  unzip inspection) preceded the E2E.

## §1 Verdict

Exports are real files from real renderers, not stubs: PPTX is
native OOXML (text, shapes, tables, charts, diagram boxes and
connectors, speaker notes), PDF is hand-rendered page geometry,
SVG comes from the shared pure serializer, PNG screenshots that
SVG in headless Chromium, and JSON is the v2 snapshot envelope.
Jobs are idempotent per deck+version+format, failures stay on
the row for retry, and downloads are project-authorized.

## §2 Design

- Shared: format enum extended (PPTX/PDF/PNG/SVG/JSON), export
  job DTO additive fields (deckVersion, fileName, sizeBytes,
  error, completedAt), `presentations/export-svg.ts` — pure
  serializer (XML escaping, theme tokens, layered diagram
  layout, stacked-deck SVG) + create-export input schema.
- Deps in apps/api: pptxgenjs, pdfkit (+@types/pdfkit),
  playwright-core. Migration
  `20261226150000_stage31320_presentation_exports` (deployed):
  job table with unique idempotencyKey, back-relations.
- API `PresentationsExportService`: create (member; derived key
  `deck:version:format`; COMPLETED reuses, FAILED resets and
  re-renders, QUEUED dedupes), list/get (viewer), download
  (viewer; server-derived stored filename under
  PRESENTATION_EXPORT_DIR, default `apps/api/exports/`,
  gitignored). Render runs async in-process; completion audits
  `presentation.exported`; failure records the error on the row.
  Reference elements resolve live entity titles at render time.
- Renderers (`presentations-export-render.ts`): PPTX 13.333x7.5
  with theme colors, native charts/tables, notes; PDF 960x540pt
  hand-drawn (bars/line/pie, tables, diagram boxes); PNG via
  Chromium (env override -> registry -> local browser-cache
  scan; clear retryable error when unavailable). Remote IMAGE
  embeds fetched with 5s/5MB caps, placeholder on failure.
- Web `export-panel.tsx`: format select, Export deck, status
  polling, blob download via `apiFetchBlob`.
- Routes: POST/GET `/presentations/:id/exports`,
  GET `.../exports/:exportId`, GET `.../exports/:exportId/download`.

## §3 Gates

| Gate                                 | Result                                                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts` | PASS 67/67 (2 serializer fixtures: XML escaping, stacking/chart/table/labels)                                                                                                         |
| API units (`src/presentations`)      | PASS 31/31                                                                                                                                                                            |
| Typecheck (turbo)                    | 21/21                                                                                                                                                                                 |
| Renderer smoke (direct node)         | PPTX zip w/ slide+table+notes XML, PDF %PDF 1 page, SVG escaped+labelled, PNG signature via Chromium                                                                                  |
| E2E `presentation-export.spec.ts`    | PASS (5 formats, PPTX unzip fidelity incl. notes part, idempotent re-POST same id, PDF /Count 2, SVG escaping, JSON v2 envelope, PNG signature, outsider 403/404, UI panel completes) |
| Serena diagnostics (3 files)         | Clean `{}`                                                                                                                                                                            |

## §4 Deferrals

- PNG/SVG cover the whole deck as a stacked image/document;
  per-slide PNG files (zip) can ride advanced UX (3.13.22).
- Line-shape PPTX connectors approximate diagonal edges with
  pptxgenjs line shapes; arrowheads not emitted.
- Export job cleanup/retention (sweep old artifacts) — belongs
  to hardening (3.13.23) with the security/perf pass.
