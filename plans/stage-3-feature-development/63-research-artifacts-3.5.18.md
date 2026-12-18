# Stage 3.5.18 — Research-to-Artifact Workflows (Implementation Plan)

Status: Implemented against §21 of `docs/plans/stage_3.5.md` (subphase 3.5.18), lean-complete. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. All eight blueprint rows are reachable from existing validated outputs (findings, competitor/opportunity/technical snapshots) through existing creation paths (Document Studio documents, ROADMAP artifacts, Brain DRAFT entities). No new generation engine is needed; templates copy validated content verbatim.

## 2. Design

- **Shared contract** (`packages/shared/src/research/artifacts.ts`): workflow enum (MARKET_DOCUMENT, COMPETITOR_MATRIX, OPPORTUNITY_MAP, PRODUCT_BRIEFS, TECHNICAL_PROPOSAL, CANDIDATE_REQUIREMENTS, EXECUTIVE_OUTLINE, ROADMAP_CANDIDATES), request (`findingIds?`, `topN?`), outputs with kind/id/artifactId/entityType.
- **Lineage storage:** new `ResearchArtifactLink` model + migration (`artifactId` unique, session FK, workflow, `findingIdsJson`). Every generated document also ends with a visible "Research lineage" section (session, finding ids+statuses, source titles) so lineage survives copy/export, not just the DB row.
- **Templates** (`apps/api/src/research/artifacts/workflow-templates.ts`, pure): one builder per workflow. Competitor matrix lines carry snapshotted capability statuses with the explicit NOT_MENTIONED-is-not-absence warning (3.5.10 rule). Executive outline puts only SUPPORTED findings on the evidence slide.
- **Service** (`research-artifact.service.ts`): loads session (member write), findings (validated against the session), latest COMPETITOR/OPPORTUNITY/TECHNICAL snapshots; PRODUCT_BRIEFS ranks opportunities by server score and creates up to `topN` (default 3) briefs with claim texts resolved from `research_claims`; CANDIDATE_REQUIREMENTS creates DRAFT REQUIREMENT Brain entities (SUPPORTED findings preferred) — never approved; ROADMAP_CANDIDATES creates a DRAFT ROADMAP artifact. All outputs recorded in `research_artifact_links` + audit.
- **Route:** `POST research/:id/artifacts` (`research-artifacts.controller.ts`).

## 3. Tests and gate

`artifacts/workflow-templates.test.ts`: lineage presence in every generated document, NOT_MENTIONED warning, brief sections (assumptions/risks/experiments/evidence), executive-outline evidence discipline, opportunity ranking. Gate: **generated artifacts preserve their research lineage and remain editable** — lineage is in both the link table and the document body; editability is the existing Document Studio surface.

## 4. Honest deferrals

Diagrams/canvases from research (opportunity maps as CANVAS artifacts) stay text documents in this stage — the mapper rows land as editable documents first; Canvas integration belongs to Stage 3.6. Presentation output is an executive _outline_ document, not a rendered deck (Presentation Studio is a later stage). Roadmap candidates are a DRAFT text artifact, not committed roadmap items.
