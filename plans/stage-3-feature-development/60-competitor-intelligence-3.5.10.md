# Stage 3.5.10 — Competitor Intelligence Engine, lean-complete (Implementation Plan)

Status: Implemented against §"Subphase 3.5.10" of the Research Runtime &
Engines plan. Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/research_runtime_&_engines_7a6208eb.plan.md`.

## 1. Verdict on the written plan

Sound. The §13 critical distinction — absence of evidence is never
"absent/unsupported feature" — is structural in the DTOs
(`VERIFIED|UNVERIFIED|NOT_MENTIONED`) and enforced by server validation:
a capability whose evidence does not check out is downgraded to
UNVERIFIED and stays listed. Monitoring is lean: on-demand snapshot
diffs, no scheduling.

## 2. Requirements

Competitor profiles (company, product, website, audience, positioning,
capabilities with evidence, pricing with retrieval dates, integrations,
strengths/weaknesses, sources, last-verified), grounded synthesis only
from session claims, and a snapshot compare endpoint.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `competitorCapabilityStatusSchema`, evidence/capability/pricing/profile/
  report DTOs, analysis DTO + generate request, `competitorCompareSchema`
  (profiles added/removed, capability status changes, pricing changes).
- **COMPETITOR blueprint seeding** (`research.service.ts` `generatePlan`):
  seven deterministic steps (discovery + direct/indirect classification →
  positioning/audience → capabilities → pricing → integrations →
  differentiation → monitoring baseline) with blueprint queries and
  grounding coverage criteria; gateway summary/scope/budget preserved.
- **Engines service** (`research-engines.service.ts`):
  `POST /research/:id/competitor-analysis` catalogues claims (with their
  source ids) + sources, calls the gateway
  (`RESEARCH_COMPETITOR_JSON_REQUEST`), strictly validates, then enforces
  grounding: VERIFIED evidence quotes must appear in the cited claim's
  quote/text and name the claim's own source; `retrievedAt` is always
  stamped from the source row (gateway values never trusted); VERIFIED
  with no surviving evidence → UNVERIFIED (row kept); NOT_MENTIONED rows
  carry no evidence; pricing rows must cite a real claim or are dropped;
  `lastVerifiedAt` is the newest evidence/pricing stamp. Snapshots persist
  in `research_analyses` (kind COMPETITOR, shared with 3.5.9).
  `GET` list/get-by-id, plus `GET …/compare?from=&to=` diffing two
  snapshots (profiles added/removed by company, capability status
  changes including additions/removals, pricing amount/currency changes).
  No claims → 400. Cross-kind or foreign snapshot ids → 404.
- **AI test provider** (`packages/ai-core`): deterministic fake competitor
  handler — one VERIFIED capability with a real quote, one VERIFIED claim
  with no evidence (server downgrades), one NOT_MENTIONED, pricing citing
  a real claim with a placeholder date (server stamps the real one).
- **Web** (`research-workspace.tsx`): Competitor analysis section
  (COMPETITOR sessions) — Generate button, snapshot picker, profile cards
  with capability matrix (VERIFIED/UNVERIFIED/NOT_MENTIONED visually
  distinct, evidence quotes with retrieval dates), pricing rows with
  retrieved stamps, integrations/strengths/weaknesses, source counts,
  last-verified stamp, and a compare-snapshots diff view.

## 4. Verification

- Unit `research-engines.service.test.ts` (8 new tests, 20 total):
  verified kept with stamped retrievedAt, unevidenced verified →
  UNVERIFIED kept, fabricated quote dropped → UNVERIFIED, wrong-source
  evidence dropped, NOT_MENTIONED evidence cleared, pricing kept/dropped
  by claim validity with stamps, diff added/removed/status/pricing,
  identical snapshots → empty diff.
- API `Subphase 3.5.10` test: COMPETITOR blueprint steps + criteria,
  no-claims 400, grounded extraction, VERIFIED capability with matching
  quote + source stamp, Single sign-on downgraded UNVERIFIED (present),
  Mobile apps NOT_MENTIONED, pricing Entry plan with preserved
  retrievedAt, lastVerifiedAt stamped, snapshot list/get, cross-kind id
  404, compare identical snapshots → empty diff, missing params 400,
  unknown snapshot 404, viewer 403 generate / 200 compare, outsider 404.
- E2E research workspace extended: on the COMPETITOR investigation add
  source → extract claims → generate → profile shows VERIFIED quote,
  Single sign-on UNVERIFIED, Entry plan pricing.
- Typecheck, lint, builds pass.

## 5. Remaining limits

- Profiles synthesize only from captured session claims (≤40 catalogued);
  companies or capabilities outside the evidence are not invented.
- Quote grounding is textual (quote must appear in the cited claim),
  not semantic entailment.
- Monitoring is on-demand between snapshots; no scheduled collection or
  alerts (stated honestly in UI copy).
