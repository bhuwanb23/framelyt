# Stage 3.8.12 — Evidence & Traceability (Implementation Plan)

Status: Implemented against §16 of `docs/plans/stage_3.8.md` (subphase 3.8.12). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Evidence reuses `SourceReference` (the Product Brain's existing provenance mechanism) rather than a new table, and the blueprint's honesty rule is enforced structurally: the matrix only ever shows links that were recorded — missing links are listed as _missing_, never fabricated or inferred.

## 2. Design

- **Attach:** member role; verificationStatus SUPPORTED requires a non-empty excerpt (400 otherwise — a claim without quoted evidence cannot be "supported"); optional link to a SOURCE entity validated same-project; archived requirement rejects new evidence (409). Remove via DELETE on the reference id.
- **Traceability matrix** (per requirement): evidenceCount (SourceReference group-by), decisionLinks/taskLinks (Relationship rows to DECISION/TASK entities, both directions), hasCriteria, verification ∈ VERIFIED (all criteria MET) | EXCEPTED (criteriaException) | PENDING (criteria exist, none/a few MET) | MISSING (no criteria, no exception), and `missingLinks ⊆ {EVIDENCE, CRITERIA, VERIFICATION_METHOD}` computed from the same row — the UI and API can never disagree.
- **UI:** traceability panel = evidence attach form + per-requirement evidence list, and the matrix table (Req / Evidence / Decisions / Tasks / Verification / Missing).

## 3. Tests and gate

| Gate                                                                                                                    | Result |
| ----------------------------------------------------------------------------------------------------------------------- | ------ |
| MiMo probe (evidence 201 SUPPORTED "Interview #12"; matrix REQ row evidence=1, missing=[CRITERIA, VERIFICATION_METHOD]) | pass   |
| E2E `requirements-intelligence.spec.ts` (UI attach + matrix shows REQ-001; API row evidenceCount=1, missing ∌ EVIDENCE) | pass   |

## 4. Honest deferrals

Decision/task links are counted from Relationship rows only — documents that merely _mention_ a requirement in prose are not counted as links (no text-mining guesses). The full chain view (Research→…→Outcome) assembles per-requirement rows; a chain-graph visualization belongs with the Roadmap-era surfaces (§30 deferrals), and the stable matrix contract is what those will consume.
