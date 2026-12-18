# Stage 3.5.12 — Product Opportunity Engine, lean-complete (Implementation Plan)

Status: Implemented against §"3.5.12 Product Opportunity Engine — lean-complete"
of the Customer→Critic plan.
Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/customer_opportunity_technical_verification_critic_e12a45e2.plan.md`.

## 1. Verdict on the written plan

Sound. Opportunities are only as trustworthy as their evidence, assumptions,
risks, and validation experiments — so the gate is server-side: ungated
opportunities are dropped and counted, never ranked. Prioritization scores
are computed by the server from typed inputs whose origin (AI-proposed vs
human-entered) is preserved and displayed, so an inferred score is never
mistaken for a human judgment.

## 2. Requirements

Opportunity identification with supporting evidence, target segment,
alternatives, solution direction, differentiation hypothesis, feasibility,
assumptions, risks, validation experiments, and prioritization scoring
(RICE/ICE/custom) with transparent, editable inputs.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `opportunityReportSchema` (full opportunity structure; server-computed
  `evidenceStrength`, `scoreInputs{framework, inputs[{key, value, origin}]}`,
  nullable `score`, `droppedCount`), generate request with optional
  framework override and `humanScores`.
- **PRODUCT_DISCOVERY blueprint seeding** (`research.service.ts`): evidence
  review → problem→segment mapping → alternatives → solution directions →
  evidence strength → validation experiments → transparent ranking.
- **Synthesis** (`ResearchEnginesService.generateOpportunityAnalysis`,
  marker `RESEARCH_OPPORTUNITY_JSON_REQUEST`): exported pure
  `validateOpportunityReport` drops any opportunity lacking a valid evidence
  claim, an assumption, a risk, or a validation experiment with valid claims
  (counted in `droppedCount`); computes `evidenceStrength` from claim
  statuses (SUPPORTED 1.0, PARTIALLY_SUPPORTED 0.5, UNVERIFIED 0.25,
  CONTRADICTED −0.5 → 0–100); computes scores server-side (RICE =
  Reach×Impact×Confidence÷Effort, ICE = Impact×Confidence×Ease, CUSTOM =
  sum; incomplete inputs → `score: null`, ranked last); human-entered
  request inputs override same-key gateway inputs with origin
  `HUMAN_ENTERED`. Report sorted by computed score desc, strength tiebreak.
  Snapshot kind `OPPORTUNITY` in `research_analyses`; no claims → 400.
  Routes `POST/GET /research/:id/opportunity-analysis`(+`/:analysisId`).
- **AI test provider**: fake handler proposing a scored RICE opportunity
  (fake score 9999, fake strength 98), an ICE opportunity (fake score null),
  and an ungated fabricated-claim opportunity that must be dropped.
- **Web**: Opportunity section for PRODUCT_DISCOVERY sessions — ranked
  cards with server score + framework, evidence-strength counts, typed
  score inputs with origin badges (human inputs highlighted), assumptions,
  risks, alternatives, validation experiments, dropped-count note,
  snapshot picker.

## 4. Verification

- Unit `research-engines.service.test.ts` (12 new opportunity tests):
  RICE/ICE/CUSTOM math, missing-key and zero-effort nulls, non-finite null;
  gate drops for each failed leg with `droppedCount`; invalid assumption /
  experiment claim filtering; strength weighting (SUPPORTED 100, mixed 25,
  UNVERIFIED 25); human override precedence + origins; partial-key human
  override; framework override; ranking order (score desc, strength
  tiebreak, unscored last).
- API `Subphase 3.5.12`: PRODUCT_DISCOVERY blueprint objectives/criteria,
  no-claims 400, `droppedCount` 1, RICE recomputed 1000 (not 9999),
  strength 25 from one UNVERIFIED claim (not fake 98), ICE 480, ranking
  order; second generation with human scores → score 5, all inputs
  `HUMAN_ENTERED`, re-ranked last; snapshot round-trip (list of 2),
  viewer 403 / outsider 404.
- Web build passes; typecheck/lint in final regression.

## 5. Remaining limits

- Scores are only as good as their typed inputs; the server guarantees the
  arithmetic and provenance, not the judgment behind the numbers.
- Evidence strength is a status-weighted heuristic over linked claims, not
  an entailment model.
- No live model: synthesis proof via the fake provider.
