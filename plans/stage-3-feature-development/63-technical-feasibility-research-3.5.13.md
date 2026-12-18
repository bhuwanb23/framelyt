# Stage 3.5.13 — Technical Feasibility Research, lean-complete (Implementation Plan)

Status: Implemented against §"3.5.13 Technical Feasibility Research — lean-complete"
of the Customer→Critic plan.
Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/customer_opportunity_technical_verification_critic_e12a45e2.plan.md`.

## 1. Verdict on the written plan

Sound. Technical comparisons fail when guesses are dressed as measurements.
The server enforces the honesty rules: every assessment link must resolve to
a session claim, workload "facts" without a claim are demoted to explicit
assumptions, uncertainties without evidence are forced to require a
benchmark, and a recommendation must name an option actually compared and
cite valid claims.

## 2. Requirements

Workload definition, capability investigation, API/integration feasibility,
options × criteria comparison matrix (operational complexity, licensing,
security), cost estimates, performance uncertainties, benchmarks/proof-of-
concept, and an evidence-grounded recommendation.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `technicalReportSchema` (workloadAssumptions with CLAIM|ASSUMPTION origin,
  options with criteria + costEstimates, uncertainties with
  `requiresBenchmark`, benchmarks, nullable recommendation), generate
  request, DTO kind `TECHNICAL`.
- **TECHNICAL blueprint seeding** (`research.service.ts`): workload
  definition → capability/docs investigation → API & integration
  feasibility → comparison matrix → performance uncertainties →
  benchmarks/PoC recommendation.
- **Synthesis** (`ResearchEnginesService.generateTechnicalAnalysis`, marker
  `RESEARCH_TECHNICAL_JSON_REQUEST`): exported pure
  `validateTechnicalReport` filters every criteria/benchmark/uncertainty/
  recommendation claimId to session claims; demotes CLAIM workload
  assumptions lacking a valid claim to `ASSUMPTION` with null claimId;
  forces `requiresBenchmark: true` on uncertainties with no valid supporting
  claim; nulls any recommendation whose option is not in the matrix or
  whose rationale cites no valid claim. Snapshot kind `TECHNICAL` in
  `research_analyses`; no claims → 400. Routes
  `POST/GET /research/:id/technical-analysis`(+`/:analysisId`).
- **AI test provider**: fake handler comparing PostgreSQL vs a graph
  database, with a fabricated-claim workload "fact", a fabricated-claim
  criterion, and an unevidenced throughput uncertainty — all corrected
  server-side.
- **Web**: Technical section for TECHNICAL sessions — recommendation banner
  (or explicit "no recommendation"), workload assumptions with origin
  labels, per-option criteria cards (complexity/licensing/security/evidence
  counts) with cost estimates, uncertainties with benchmark flags,
  benchmarks list, snapshot picker.

## 4. Verification

- Unit `research-engines.service.test.ts` (6 new): claim filtering across
  criteria/uncertainties/benchmarks; benchmark forcing for fabricated-
  backing uncertainty vs grounded passthrough; workload demotion (valid
  CLAIM kept, fabricated CLAIM demoted, ASSUMPTION normalized);
  recommendation kept for real option + valid claim, nulled for unknown
  option, nulled for unsupported rationale, null stays null.
- API `Subphase 3.5.13`: TECHNICAL blueprint objectives/criteria,
  no-claims 400, options [PostgreSQL, Graph database], fabricated criterion
  link filtered, cost estimate preserved (250 USD), uncertainty forced to
  `requiresBenchmark`, workload fact demoted, benchmark links valid,
  recommendation kept (PostgreSQL), snapshot round-trip, viewer 403 /
  outsider 404.
- Web build passes; typecheck/lint in final regression.

## 5. Remaining limits

- Assessments are gateway prose over grounded claims; the server guarantees
  link validity and gating, not engineering truth.
- Cost estimates are labeled estimates with a stated basis — not quotes.
- No live benchmark execution: benchmarks are planned, recorded, and
  linked; running them is a follow-up.
