# Stage 3.4.8 — AI Agent Document Operations (Implementation Plan)

Status: Implemented against §12 of `docs/plans/stage_3.4.md` (subphase
3.4.8). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. `document.export` is registered but returns a coded
not-available error (export rendering is 3.4.17) — no fake success.
Agent proposals on APPROVED documents stage only (approval gates
application), matching the spec's safety line literally.

## 2. Requirements

Agent tools: document.create_draft, document.read, document.search,
document.generate_section, document.propose_edit,
document.insert_block, document.add_reference, document.validate,
document.request_review, document.export. Safety: draft creation
automatic, approved-doc modifications require approval, every call
logged, project permissions respected, bounded limits. Gate: agent
completes a document workflow without bypassing approvals/artifacts.

## 3. Implemented

- **Registry** (`packages/shared/src/agent.ts`): 10 `document.*` tool
  names; write subset in `WRITE_TOOLS` (AGENT-mode only).
  `ToolsService`: permissions (READ / CREATE_DRAFT / PROPOSE_CHANGE —
  never APPROVE/PUBLISH), model-facing `TOOL_DEFINITIONS` for all 10.
- **Handlers delegating only:** create_draft → DocumentsService (or
  TemplatesService.instantiateTemplate when templateId given), DRAFT
  forced, provenance recorded; read/search → document DTO/title
  search; generate_section → generation service (text only,
  `applied:false`); propose_edit → `DocumentEditService.suggestEdit`
  (staged); insert_block/add_reference → new
  `proposeInsert`/`proposeAddReference` staged helpers in
  DocumentEditService; validate → structural checks (PM shape, block
  ids, reference labels); request_review → DRAFT→IN_REVIEW via
  documents update (revision-aware); export → coded
  `DOCUMENT_EXPORT_NOT_AVAILABLE` (arrives 3.4.17).
- **Wiring:** AgentModule imports DocumentsModule and vice versa via
  `forwardRef` (ToolsService ↔ staged-changes cycle resolved).
- **Safety inherited unchanged:** ASK read-only rejection, permission
  map (no mapping → deny), project access checks in every handler,
  ≤10 steps/run schema bound, tool-call events + audit on runs.

## 4. Verification

- API `it("Subphase 3.4.8: …")` green: ASK create_draft FAILED
  (read-only); AGENT search/read/validate COMPLETED with expected
  outputs; create_draft lands DRAFT with run provenance; 4-step
  workflow (generate_section → propose_edit → add_reference →
  insert_block) COMPLETED with `applied:false` throughout and
  document revision/content untouched; TOOL_RESULT events logged;
  request_review → IN_REVIEW; propose on APPROVED stages only
  (content + revision byte-identical after); export FAILED with
  3.4.17 message; 11 steps → 400; outsider → 404.
- Full regression: API suite **45/45**; E2E document set green
  (templates, generation, inline-ai-edit, workspace, editor — the
  editor spec needed a hydration-race hardening in its setup:
  assert filled value before submit).
- API lint clean; web typecheck/lint baseline unchanged (this
  subphase is API-only, no UI change).
