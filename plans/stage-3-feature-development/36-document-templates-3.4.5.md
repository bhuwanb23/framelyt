# Stage 3.4.5 — Document Templates (Implementation Plan)

Status: Implemented against §9 of `docs/plans/stage_3.4.md` (subphase
3.4.5). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Two scope calls made explicit: (a) AI-assisted template
completion is delivered through 3.4.6 generate-from-template rather
than a separate template-completion flow; (b) the palette gets no new
template command this pass — the explorer picker is the creation path.

## 2. Requirements

Professional PM structures: PRD, Product Brief, Feature Spec, Research
Report, Competitor Analysis, Product Strategy, Technical Handoff,
Release Plan, Meeting Notes, Business Case. Features: template picker,
preview, custom templates, variables, AI-assisted completion,
workspace templates, versioning. Gate: create a valid document from a
template and customize it without losing structure.

## 3. Implemented

- **DB:** `DocumentTemplate` model + migration
  `20261217140000_stage345_templates` (23 migrations; deployed to
  dev.db and test.db). `workspaceId null` = built-in seed; `sections`/
  `variables` JSON text; `version` int; `isBuiltIn`.
- **Shared** (`packages/shared/src/documents.ts`): `templateSectionSchema`,
  `documentTemplateDtoSchema`, `createTemplateSchema`/
  `updateTemplateSchema`/`instantiateTemplateSchema` (strict),
  `substituteTemplateVariables`, `templateToProseMirrorDocString`
  (heading + guidance paragraph + empty paragraph per section, block
  ids assigned).
- **Seeds:** the 10 built-ins with the spec's core sections, seeded
  idempotently on module init (`TemplatesService.onModuleInit`,
  find-first by key+null workspace). PRD/Feature Spec/Business Case
  declare one variable each (`product_name`/`feature_name`).
- **API** (`apps/api/src/documents/templates.{service,controller}.ts`):
  `GET /projects/:id/templates` (built-ins + workspace merged),
  `GET /templates/:id`, `POST /workspaces/:id/templates` (member+;
  slug key; per-workspace key clash → 409), `PATCH /templates/:id`
  (workspace only, bumps `version`; built-in → 403),
  `POST /templates/:id/instantiate` ({projectId, title?, variables} →
  `DocumentsService.createDocument`). Outsider 404 (workspace access),
  viewer write 403.
- **Web:** explorer gains a "Document template" select under the type
  picker with section preview + variable inputs; picking a template
  instantiates server-side and opens the tab; blank path unchanged.

## 4. Verification

- API `it("Subphase 3.4.5: …")` green: seeds listed (≥10 built-ins),
  PRD instantiate yields valid PM doc with unique non-empty block ids
  and expected headings, custom template slug/version/variable
  substitution (`Ship {{product_name}}` → `Ship StudyLoop`), PATCH
  bumps version 1→2, built-in PATCH 403, viewer create 403, outsider
  list/get 404.
- E2E `document-templates.spec.ts` green (serial): picker lists
  built-ins → PRD preview shows sections → variable filled →
  instantiate opens rich editor titled "PRD" with structure → type →
  Saved.
- Web typecheck clean; source lint 0 errors / 8 warnings (baseline);
  API lint clean.
