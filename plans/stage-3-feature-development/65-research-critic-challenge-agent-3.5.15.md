# Stage 3.5.15 — Research Critic & Challenge Agent, lean-complete (Implementation Plan)

Status: Implemented against §"3.5.15 Research Critic & Challenge Agent — lean-complete"
of the Customer→Critic plan.
Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/customer_opportunity_technical_verification_critic_e12a45e2.plan.md`.

## 1. Verdict on the written plan

Sound. A critic that only rephrases positives is worthless; weaknesses must
be seeded deterministically from the evidence substrate (sample size,
claim statuses, verification outcomes, snapshot coverage) so the seeded-
weakness acceptance gate holds even with a fake model. The gateway pass may
add phrasing, but ungrounded challenges are discarded, and an empty result
is explicitly not an approval.

## 2. Requirements

Challenge selection bias, unsupported assumptions, contradictory evidence,
weak market gaps, missing competitor coverage, and ranking overreach —
each with linked evidence and a recommended experiment — plus coverage
stats over claims/findings/analyses examined.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `criticReportSchema` (coverage{claimsExamined, findingsExamined,
  analysesExamined, unsupportedShare, smallSample}, challenges[{kind,
  targetType, targetId, statement, evidenceClaimIds, severity,
  recommendedExperiment}], summary, generatedAt), DTO kind `CRITIC`.
- **Deterministic detectors** (exported pure `detectCriticChallenges`):
  claims < 5 → SELECTION_BIAS (severity scales with thinness);
  market-wide finding statements on a small sample →
  OVERGENERALIZATION; findings whose linked claims are mostly weak
  (UNVERIFIED/OUTDATED, or UNSUPPORTED in the latest VERIFICATION snapshot
  when present) → UNSUPPORTED_ASSUMPTION; CONTRADICTED claims →
  CONTRADICTORY_EVIDENCE; MARKET session without a COMPETITOR snapshot →
  MISSING_COMPETITOR; ASSUMPTION-type or claim-less sizing figures in the
  latest MARKET snapshot → WEAK_MARKET_GAP (TAM high); top opportunity
  with evidenceStrength < 40 → RANKING_CHALLENGE.
- **Validation** (exported pure `validateCriticChallenges`): keeps only
  challenges whose evidenceClaimIds all exist in the session and whose
  target exists; dedupes by (kind, targetId), deterministic first.
- **Service** (`ResearchEnginesService.generateCriticAnalysis`, marker
  `RESEARCH_CRITIC_JSON_REQUEST`): loads claims/findings/evidence links and
  the latest MARKET/COMPETITOR/OPPORTUNITY/VERIFICATION snapshots, runs
  detectors, adds a supplementary gateway pass when claims exist (invalid
  gateway output falls back to detectors only), merges through validation,
  persists kind `CRITIC`, audits `research.critic.created`. Zero challenges
  still carry coverage + an explicit "not an approval" summary. Runs on an
  empty session. Routes `POST/GET /research/:id/critic`(+`/:analysisId`).
- **AI test provider**: fake handler proposes one grounded
  ALTERNATIVE_EXPLANATION (kept), one fabricated-target challenge
  (dropped), one fabricated-evidence challenge (dropped).
- **Web**: Critic panel for all sessions — run button, coverage header with
  unsupported share + small-sample flag, summary line, challenge cards
  grouped by kind with severity/target/evidence counts and recommended
  experiments, snapshot picker.

## 4. Verification

- Unit (10 new): seeded weak MARKET session yields SELECTION_BIAS +
  OVERGENERALIZATION + UNSUPPORTED_ASSUMPTION (HIGH, both evidence claims) +
  MISSING_COMPETITOR; contradicted claim flagged; healthy 6-claim session
  yields zero challenges; ASSUMPTION figures → WEAK_MARKET_GAP (TAM HIGH,
  SAM MEDIUM, grounded SOM untouched); top opportunity strength 25 →
  RANKING_CHALLENGE, 40 → none; verification UNSUPPORTED overrides
  SUPPORTED-looking statuses; verification finding-level UNSUPPORTED
  challenges the finding; adequate sample suppresses bias/overgeneralize;
  validator drops fabricated evidence/targets and dedupes.
- API `Subphase 3.5.15`: empty MARKET session → SELECTION_BIAS +
  MISSING_COMPETITOR with "not an approval" summary; two extracted claims +
  market-wide SUPPORTED finding → coverage {2 claims, 1 finding, share 1,
  smallSample}, all four seeded kinds present, grounded gateway challenge
  kept, both fabricated gateway challenges dropped, every surviving
  evidenceClaimId real; snapshot round-trip; viewer 403 / outsider 404.
- E2E: research-workspace spec gains Verification ("Checked 2 claim(s)",
  "Verified 2") and Critic (SELECTION_BIAS + MISSING_COMPETITOR on the
  MARKET session) segments.
- Web build passes; typecheck/lint in final regression.

## 5. Remaining limits

- Detectors are threshold heuristics over recorded statuses, not semantic
  critique; the gateway pass adds phrasing only.
- Latest-snapshot semantics: older snapshots are not re-litigated.
- No scheduling: the critic runs on demand against current evidence.
