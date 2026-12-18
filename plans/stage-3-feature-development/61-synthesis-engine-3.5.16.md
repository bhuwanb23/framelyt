# Stage 3.5.16 — Research Synthesis Engine (Implementation Plan)

Status: Implemented against §19 of `docs/plans/stage_3.5.md` (subphase 3.5.16), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the established lean scoping: the five engine snapshots (3.5.9–3.5.13) plus verification/critic already produce validated per-capability reports in `research_analyses`. 3.5.16 does not re-solve analysis — it **promotes** a completed investigation into one structured, editable Document Studio report with mandatory sections and citation validation.

Groundwork in this subphase: `packages/shared/src/research.ts` (1,364 lines) split into `packages/shared/src/research/` domain modules (core, source, finding, session, events, claim, actor, connector, runtime, market, competitor, customer, opportunity, technical, verification, critic, service), each ≤ ~160 lines; `research.ts` is now a pure re-export barrel with an unchanged public surface (shared typecheck + tests green).

## 2. Design

- **Shared contract** (`packages/shared/src/research/report.ts`): report types (brief, market report, competitor comparison, customer insight, opportunity assessment, technical evaluation, executive summary, discovery report), sections with `findingIds`/`sourceIds`, DTO with objective/scope/methodology/limitations/sources.
- **Storage:** new `ResearchReport` model + migration `20261218180000_stage3516_research_reports`. `reportJson` holds the validated payload; `artifactId` links the rendered Document.
- **Assembly** (`apps/api/src/research/synthesis/`):
  - `report-templates.ts` — deterministic, pure: findings grouped by evidence status (SUPPORTED → key findings, CONTRADICTED → contradictory, ASSUMPTION → opportunities-with-warning, UNVERIFIED → risks), mandatory sections always present, empty evidence base becomes a stated limitation.
  - `citation-validator.ts` — pure: strips finding/source ids that do not resolve in the session; a claim-bearing section with no valid citation produces a limitation entry.
  - `doc-builder.ts` — ProseMirror JSON rendering; `reference` citation chips only for findings already saved to the Product Brain (resolvable via 3.4.9/3.4.10), otherwise the section's source list carries the citation.
  - `report.service.ts` — loads session (project access first: outsider 404, viewer 403 on write), gathers findings/evidence/sources/claims/latest engine snapshots, folds snapshot summaries in verbatim (copied lines, never paraphrased), validates, creates a `RESEARCH_REPORT` document via `DocumentsService.createDocument`, persists the report row, writes an audit event.
- **Routes** (`research-reports.controller.ts`, thin): `POST research/:id/reports`, `GET research/:id/reports`, `GET research/:id/reports/:reportId`.

## 3. Tests and gate

`synthesis/report.test.ts` (pure unit): citation stripping + limitation-on-uncited-section, status grouping (assumptions never promoted into key findings), mandatory sections, empty-evidence limitation, verbatim snapshot summarisation, doc-builder chip gating. Gate: **a completed investigation produces a structured document with valid citations and clearly stated limitations** — proven by the validator/template/doc-builder tests plus API typecheck.

## 4. Honest deferrals

No model call in synthesis (deterministic assembly from already-validated snapshots/findings — live-provider quality is a provider concern, not re-litigated here). Research sources are cited by title in the Sources section until 3.5.17 saves them to the Brain, after which Brain-backed findings render as citation chips. Report editing happens in Document Studio (existing surface), not a bespoke report editor.
