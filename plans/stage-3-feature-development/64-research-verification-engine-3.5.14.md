# Stage 3.5.14 — Research Verification Engine, deterministic (Implementation Plan)

Status: Implemented against §"3.5.14 Research Verification Engine — deterministic, no gateway"
of the Customer→Critic plan.
Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/customer_opportunity_technical_verification_critic_e12a45e2.plan.md`.

## 1. Verdict on the written plan

Sound — and the strongest acceptance gate in this batch precisely because no
model is involved. Verification re-checks the evidence substrate directly:
if a citation is fabricated, a quote is wrong, or a number appears nowhere
in the cited source, the checker fails it by construction.

## 2. Requirements

Per claim: citation exists, quote appears in the cited source, every numeric
token in the claim appears in the source, freshness (>2 years warns),
contradiction status. Per finding: aggregate linked-claim outcomes into
VERIFIED / PARTIALLY_SUPPORTED / CONFLICTING / UNSUPPORTED / REQUIRES_REVIEW.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `verificationReportSchema` (scope, per-subject results with typed checks,
  per-status counts), outcome enums, DTO kind `VERIFICATION`. (Status enums
  named `researchVerificationStatusSchema` to avoid clashing with the
  product-brain `VerificationStatus` export.)
- **Pure checker** (`ResearchEnginesService.verifySessionEvidence`, exported):
  per claim — CITATION_EXISTS (source in session), QUOTE_MATCH (normalized
  substring of claim quote in source snapshot/excerpt; missing quote warns),
  NUMERIC_MATCH (every numeric token of claim text present in cited source;
  comma/decimal normalized), FRESHNESS (WARN when publishedAt/retrievedAt
  older than 2 years or undated), CONTRADICTION (FAIL when claim status is
  CONTRADICTED). Claim status: contradicted → CONFLICTING; grounding FAIL →
  UNSUPPORTED; warnings only → PARTIALLY_SUPPORTED; else VERIFIED. Per
  finding — aggregate linked claims via evidence links: any CONFLICTING →
  CONFLICTING; any UNSUPPORTED → UNSUPPORTED; all VERIFIED → VERIFIED;
  mixed/partial → PARTIALLY_SUPPORTED; no linked claims → REQUIRES_REVIEW.
  Finding checks carry the flattened linked-claim checks with claimIds.
- **Service** (`runVerification`): loads claims/sources/findings/evidence
  links, runs the checker, persists kind `VERIFICATION` in
  `research_analyses`, audits `research.verification.created`. No gateway
  call. Routes `POST/GET /research/:id/verification`(+`/:analysisId`).
  Runs cleanly on an empty session (scope 0/0).
- **Web**: Verification panel for all sessions — run button, counts header,
  per-finding and per-claim results with failed/warned check details,
  snapshot picker.

## 4. Verification

- Unit seeded-fabrication suite (8 new): clean claim+finding VERIFIED;
  fabricated citation detected (CITATION+QUOTE fail); wrong quotation
  detected; unsupported number (99 not in source) detected with token in
  detail; stale source warns → both claim and finding PARTIALLY_SUPPORTED;
  contradicted claim+finding CONFLICTING; orphan finding REQUIRES_REVIEW;
  mixed finding sinks to UNSUPPORTED; counts/scope exact.
- API `Subphase 3.5.14`: empty-session run (0/0), two extracted claims +
  linked SUPPORTED finding all VERIFIED with all five check kinds present;
  source excerpt mutated via prisma → re-run flips all three subjects to
  UNSUPPORTED with QUOTE_MATCH FAIL; snapshot round-trip (3 snapshots),
  viewer 403 / outsider 404.
- Web build passes; typecheck/lint in final regression.

## 5. Remaining limits

- Quote matching is normalized substring, numeric matching is token
  presence — not semantic entailment.
- Freshness is a 2-year heuristic over recorded dates.
- Contradiction detection uses recorded claim status; the checker does not
  infer new contradictions between claims.
