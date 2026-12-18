# Stage 3.5.11 — Customer Research Engine, lean-complete (Implementation Plan)

Status: Implemented against §"Subphase 3.5.11" of the Customer→Critic plan.
Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/customer_opportunity_technical_verification_critic_e12a45e2.plan.md`.

## 1. Verdict on the written plan

Sound. Customer evidence (transcripts, reviews, tickets, notes) arrives as
ordinary captured sources; the engine synthesizes themes only from grounded
claims, and every acceptance-gate property (verbatim quotes, accurate
supporting counts, honest small samples, no fabricated participants) is
enforced server-side rather than trusted from the model.

## 2. Requirements

Interview summarization, pain-point extraction, jobs-to-be-done, feedback
clustering/themes, segment comparison, sentiment, contradiction detection,
gap identification — with original quotations preserved, customer statements
distinguished from AI interpretation, and no market-wide generalization from
small samples.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `customerReportSchema` (server-computed `sampleSize`, themes with
  sentiment + verbatim quotes + `supportingObservations`, pain points,
  jobs-to-be-done, segments, contradictions, gaps,
  `generalizationWarning`), customer DTO + generate request.
- **CUSTOMER blueprint seeding** (`research.service.ts`): segments →
  evidence collection → JTBD → pain-point themes/sentiment →
  contradictions → gaps/sample limits.
- **Synthesis** (`ResearchEnginesService.generateCustomerAnalysis`, marker
  `RESEARCH_CUSTOMER_JSON_REQUEST`): exported pure `validateCustomerReport`
  drops quotes not present verbatim in the cited claim, strips
  `participantName` unless a source author matches (participants never
  fabricated), recomputes `supportingObservations` as distinct valid claim
  count, overwrites `sampleSize` from the catalog, drops ungrounded
  themes/sections, and sets a deterministic generalization warning when
  claims < 5. Snapshot kind `CUSTOMER` in `research_analyses`; no claims → 400. Routes `POST/GET /research/:id/customer-analysis`(+`/:analysisId`).
- **AI test provider**: fake handler with deliberately wrong counts (999),
  a fabricated participant, and an empty-evidence gap claiming 7
  observations — all corrected/stripped server-side.
- **Web**: Customer analysis section for CUSTOMER sessions — sample banner
  - warning, theme cards (sentiment, recomputed counts, verbatim quotes),
    pain points/JTBD/contradictions/segments/gaps, snapshot picker.

## 4. Verification

- Unit `research-engines.service.test.ts` (3 new): verbatim quote kept +
  fabricated participant stripped + real author kept, counts/sample
  recomputed, fabricated-quote theme dropped, small-sample warning set and
  larger-sample warning preserved.
- API `Subphase 3.5.11`: CUSTOMER blueprint objectives/criteria, no-claims
  400, sampleSize `{1 source, 2 claims, 0 participants}`, small-sample
  warning, theme count 1 (not 999), participant null, contradiction
  surfaced (free praise vs paid complaint), gap observations 0 (not 7),
  snapshot round-trip, viewer 403 / outsider 404.
- Web build passes; typecheck/lint in final regression.

## 5. Remaining limits

- Inputs are captured sources; no diarization, consent workflow, or
  PII-remediation pipeline in this batch.
- Sentiment/themes are gateway assignments over grounded claims,
  server-validated — not statistical NLP models.
- Participant attribution limited to source author metadata.
