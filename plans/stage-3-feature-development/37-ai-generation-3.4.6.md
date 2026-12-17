# Stage 3.4.6 — AI Document Generation (Implementation Plan)

Status: Implemented against §10 of `docs/plans/stage_3.4.md` (subphase
3.4.6). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with one simplification: the model returns section/paragraph
text (not raw ProseMirror trees) and the server assembles + validates
the doc — structurally safer than trusting model node output, and it
keeps block-id guarantees from 3.4.2. Generate-section is API-complete
with a minimal editor button (prompt-based); full generation dialog
covers the main flow.

## 2. Requirements

Generate complete documents from prompt/template/research/artifacts;
generate/regenerate sections; multiple alternatives; preview before
saving. Reliability: no invented metrics/quotes/dates, missing info
marked explicitly, claims linked to evidence. Gate: structurally
valid, editable PRD with accurate references and identified
assumptions.

## 3. Implemented

- **Shared** (`packages/shared/src/documents.ts`): generation output
  schemas (sections/references/assumptions; unknown keys stripped for
  provider tolerance), request/preview/section DTOs (requests strict),
  `generatedOutputToProseMirrorDocString` (server-side assembly with
  assigned block ids).
- **Fake provider** (`packages/ai-core` TestAiProvider): marker-based
  deterministic payloads (`DOCUMENT_GENERATE_JSON_REQUEST`, plus
  `DOCUMENT_GENERATE_JSON_INVALID` for the rejection path) — same
  pattern as `PLAN_JSON_REQUEST`.
- **Service** `DocumentGenerationService`: member+ gate; context via
  existing `ContextService.buildContext` (Stage 3.2 engine — 3.3 not
  built, noted in code); template headings injected when templateId
  given; `AiService.generateStructured` → zod-validated output →
  assembled PM doc re-validated with `parseProseMirrorDoc` +
  `validateBlockIds` + 256 KB cap; context sources merged into
  `references`; audit event per generation.
- **Endpoints:** `POST /projects/:id/documents/generate` → preview DTO
  only (persists nothing; save via existing create), `POST
/documents/:id/generate-section` → paragraphs (revision untouched).
  Invalid model output → 400, nothing saved.
- **Web:** explorer "Generate with AI" dialog — prompt/type/template →
  preview (title editable, assumptions + sources listed, content
  preview) → Create opens the tab. Editor gets a "Generate section"
  button (heading/instruction prompts → appends AI paragraphs;
  autosave persists).

## 4. Verification

- API `it("Subphase 3.4.6: …")` green (fake provider): preview has
  Problem/Goals headings, unique block ids, ≥1 reference + assumption;
  document list still empty after preview (nothing persisted); saving
  preview creates revision 1; generate-section returns paragraphs
  with revision unchanged; invalid-output marker → 400; viewer 403;
  outsider 404.
- E2E `document-generation.spec.ts` green (serial): dialog preview
  shows structure + assumptions → create → rich editor → edit →
  Saved.
- Web typecheck clean, source lint 0/8 baseline; API lint clean.
  No live-provider proof (fake provider only, honestly noted).
