# Stage 3.4.17 — Document Export & Import (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.4.md` (subphase
3.4.17). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Dependencies shipped via the middle path (locked decision):
`docx` and `pdfkit` were installable, so DOCX is native-structure
and PDF is a real server-generated file; `mammoth` (DOCX import) and
`unpdf` (PDF text extraction) were added for import readers. No
hand-rolled OOXML/print fallbacks were needed. Two honest v1 limits:
PDF is text-layout only (no embedded images/diagrams), and binary
imports travel base64 in JSON (no multipart path exists in this API;
payloads are schema-capped).

## 2. Requirements

Export to PDF/DOCX/Markdown/HTML/text preserving headings, tables,
lists, citations and metadata; import Markdown/DOCX/text/HTML
(sanitized) and PDF via Knowledge ingestion extraction.

## 3. Implemented

- **Contracts** (`packages/shared/src/documents.ts`): export/import
  format enums, export/import request + result schemas, payload caps
  (`IMPORT_TEXT_MAX_CHARS`, `IMPORT_FILE_MAX_CHARS`).
- **Export** (`DocumentExportService` in
  `apps/api/src/documents/document-export.service.ts`): native PM
  walkers for Markdown/HTML/text (reference chips render as
  `[Label]`, citations with excerpt, embeds labeled, marks and safe
  links preserved, HTML hrefs allowlisted); DOCX via `docx`
  (native heading styles, real numbering lists, tables);
  PDF via `pdfkit` text layout. `POST /documents/:id/export`
  (member+; viewer 403, outsider 404) streams bytes with
  Content-Disposition; audit `document.exported`. The 3.4.8
  `document.export` agent tool stub now generates + audits and
  returns metadata + downloadPath (tool results cannot carry binary).
  Server CORS now exposes `Content-Disposition` (browsers hide it
  from cross-origin fetch otherwise — the download filename was
  silently falling back before this).
- **Import**: `POST /projects/:id/documents/import` (member+).
  Markdown/text via small hand-rolled block parsers; HTML via
  extract-only parsing (script/style/head stripped, only
  headings/paragraphs/lists/quotes/code/tables/links survive —
  sanitization by construction); DOCX via mammoth → HTML →
  extractor; PDF via unpdf extraction routed through
  `KnowledgeService.ingest` (best-effort) plus a created document.
  Creation rides `DocumentsService.createDocument` (validation,
  block ids, entityVersion stamping all normal-path); audit
  `document.imported`.
- **UI**: Export format select + Export button (blob download) and
  Import file picker in the editor toolbar; imports bump IDE
  `dataVersion` so the new tab opens in the rich-text editor.

## 4. Verification

- API `Subphase 3.4.17` test: markdown/html/text exports contain
  heading, citation label and list item; DOCX starts `PK`, PDF
  starts `%PDF`; viewer export → 403, outsider → 404, bad format →
  400; markdown import round-trips into readable blocks; malicious
  HTML (`onclick`, `<script>`) leaves no script/handler text in
  stored content; generated DOCX and PDF (built in-test via the same
  libraries) import back with their text intact; viewer import →
  403, outsider → 404, empty import → 400.
- E2E (`document-export-advanced.spec.ts`): export triggers a real
  `.md` download whose contents match the seeded heading/body;
  importing a `.md` file opens the created document in the rich
  editor with heading + body visible.
