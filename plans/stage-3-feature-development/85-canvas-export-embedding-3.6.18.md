# Stage 3.6.18 — Export & Embedding (Implementation Plan)

Status: Implemented against §22 of `docs/plans/stage_3.6.md` (subphase 3.6.18), lean-complete per locked decision (SVG/Mermaid are structural exports; PDF is a primitive vector walker; PNG rasterizes client-side). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Export is kept honest by construction: SVG and Mermaid are generated from the same `CanvasDocument` the editor renders (never a screenshot of it), so exported diagrams stay editable downstream. The one raster format (PNG) is produced client-side from that SVG, keeping the server free of browser machinery.

## 2. Design

- **Shared** (`canvas-export.ts`): `buildCanvasSvg`, `buildCanvasMermaid`, `escapeXmlText`, `safeImageHref`; export contracts admit `SVG`/`PDF`/`JSON`/`MERMAID` with a base64 payload. All user text passes through `escapeXmlText` and image hrefs through the allowlist (see 3.6.21).
- **Server** (`CanvasExportService`): PDF via a pdfkit primitive walker (shapes/text/lines drawn from document geometry, no HTML rendering); `elementRect` geometry shared with the SVG builder; exports can pin a specific revision and can scope to the current selection; every export writes audit `canvas.exported`. Viewers may export (read-only operation, see 3.6.21).
- **Web dialog** (`canvas-export-dialog.tsx`): format picker (SVG/PDF/JSON/Mermaid/PNG), revision pin and selection scope; PNG rasterization happens in the browser from the SVG payload.
- **Document embeds**: `InsertCanvasEmbedButton` + `CanvasEmbedRenderer` in the document editor. The renderer observes `.tiptap.document-body` with a `MutationObserver`, maps each embed chip's `artifactId` to its canvas, parses the pinned version from the chip label suffix `· vN`, and injects `buildCanvasSvg` output. Wired in `document-editor.tsx`, so a document can carry a live diagram that stays pinned to the version its author chose.

## 3. Tests and gate

- **Unit/API:** `canvas-export.service.test.ts` — 4 tests (SVG escapes a `<script>` label, revision pin exports the old document, selection filter scopes elements, PDF/JSON/Mermaid payloads well-formed); shared escaping/`safeImageHref` cases in `lifecycle.test.ts`.
- **E2E:** `tests/e2e/canvas-export.spec.ts` (export dialog produces SVG; document embed renders the pinned canvas SVG inside the document body).

Gate (blueprint §22): a canvas exports as editable-structure SVG/Mermaid (plus PDF/JSON), and embeds into a document pinned to a chosen revision — proven above.

## 4. Honest deferrals

PDF is a primitive vector render (pdfkit walker), not print-fidelity layout — freeform strokes and exotic element types degrade to their primitive approximations. PNG is client-rasterized (no server screenshot service). Embeds are pinned snapshots re-rendered from the pinned revision, not live-synced to the canvas head; there is no embed size/height editor beyond the chip's own controls.
