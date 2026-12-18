# Stage 3.4.15 — Document Quality Intelligence (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.4.md` (subphase
3.4.15). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. No numeric score anywhere (counts per severity only, stated
in the UI). Consistency/feasibility come only from the AI critique,
labeled `source: ai`; the deterministic gate covers the other eight
dimensions with honest, narrow rules.

## 2. Requirements

Deterministic checks (completeness, traceability, freshness,
evidence, testability, scope, readability, clarity) + AI critique;
findings with stable ids, dimensions, severities, evidence,
suggestions; persisted reports with resolution tracking; Quality
panel UI with go-to-block.

## 3. Implemented

- **Shared contract**: `qualityFindingSchema` {id (stable hash of
  dimension+blockId+message), dimension (10 spec dimensions),
  severity error|warning|info, blockId nullable, message, evidence,
  suggestion nullable, source deterministic|ai},
  `qualityReportSchema`, run/resolve request schemas.
- **Migration** `20261217161000_stage3415_quality_reports`:
  `DocumentQualityReport` {artifactId, createdBy, findingsJson,
  resolvedJson, timestamps} (dev+test deployed, generated).
- **Server** (`QualityService`): completeness via per-documentType
  required-headings map (PRD Problem/Scope/Requirements, etc.);
  traceability (zero reference nodes); freshness from the 3.4.14
  impact scan (stale → warning, missing → error); evidence
  (numeric/date/% paragraphs with zero citations in doc);
  testability (imperative requirement-ish text without measurable
  terms); scope (no out-of-scope language → info); readability
  (sentences > 35 words); clarity (vague markers). AI critique via
  `generateStructured` with block-id-anchored prompt; fake provider
  gained a `QUALITY_JSON_REQUEST` marker handler (ai-core dist
  rebuilt). `POST /documents/:id/quality/report` (member+, persists),
  `GET .../report` (latest, 404 until run), `PATCH .../resolve`
  (member+; unknown finding → 400).
- **Editor**: Quality panel grouped by dimension with severity,
  source label, evidence quote, suggestion, Go-to-block scroll and
  persisted Resolve checkboxes; deterministic-only and include-AI
  run buttons.

## 4. Verification

- API `Subphase 3.4.15` test: defective PRD yields COMPLETENESS,
  EVIDENCE (pinned to the stat paragraph), TESTABILITY, READABILITY,
  CLARITY, SCOPE, FRESHNESS, TRACEABILITY findings; includeAi adds
  ai-sourced CONSISTENCY findings; resolve persists across GET
  latest; viewer run/resolve → 403; outsider → 404; no-report GET →
  404; clean PRD has no COMPLETENESS/TRACEABILITY/TESTABILITY/SCOPE.
- E2E: open defective doc → Quality panel lists seeded findings →
  resolve one (click + poll; the checkbox is controlled and flips
  on PATCH round-trip) → reload → same finding still resolved.
  Green in the 4/4 spec run and the 13-test document regression.
