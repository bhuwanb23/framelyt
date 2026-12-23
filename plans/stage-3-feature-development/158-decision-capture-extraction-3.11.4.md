# Stage 3.11.4 — Decision Capture & Extraction (Implementation Plan)

Status: Implemented against §8 of `docs/plans/stage_3.11.md` (subphase 3.11.4). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.4 row after 3.11.3).

## 1. Verdict on the written plan

Sound. The critical distinction (§8) is enforced structurally, not by prompt goodwill alone: extraction only produces classified candidates; a separate confirm step creates drafts exclusively for EXPLICIT_DECISION/PROPOSED_DECISION and returns skipped-with-reason for everything else, so a recommendation can never become an approved (or even drafted) decision through this path. Real-model evidence: first MiMo probe classified the seeded WhatsApp suggestion as PROPOSED_DECISION (created as draft — still not approved, gate intact but classification too loose); the prompt's classification rules were sharpened (RECOMMENDATION = suggestion without commitment/owner/next step; doubt → RECOMMENDATION) and the re-probe passed 10/10 including "recommendation skipped, title never created".

## 2. Design

- **Contracts** (`decisions/capture.ts`): 9 capture sources, 5 classifications, candidate shape (title/question/choice/rationale/confidence/alternativeTitles/evidenceTitles/relatedEntityIds restricted to the supplied existing-entity context), extract input/output, confirm input/result (created DTOs carry provenance).
- **Provenance:** payload gains optional `captureSource/captureClassification/captureSourceRef` (product-brain), DTO exposes `capture` block; create input accepts them (set only via confirm path in practice).
- **AI pattern:** copied bounded-repair `runStructured` (3 attempts, feedback injection) in the new capture service; system prompt carries the exact shape block + sharpened classification rules; marker `DECISION_EXTRACT_JSON_REQUEST` last in the user prompt, after existing-entity context (DECISION/REQUIREMENT/GOAL titles+ids, ≤40) and source text. Fake branch in ai-core returns one EXPLICIT_DECISION + one RECOMMENDATION deterministically.
- **Endpoints:** `POST projects/:id/decisions/extract` (read-gated via assertProjectAccess — writes nothing), `POST projects/:id/decisions/capture/confirm` (member-gated via createDecision per confirmed candidate; alternatives mapped from titles, `selectedAlternativeId` set only on exact title==choice match).
- **UI:** capture panel (source select, optional reference, source text, Extract → classified candidate checklist with confidence → Confirm selected) mounted under the studio row; result line reports created/skipped counts.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                 | Result                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| MiMo probe `req311-waved-probe.mjs` (real mimo-v2.6:9b): extract 201, ≥2 candidates, explicit present, confirm creates only explicit/proposed, recommendation skipped + never created                                | pass 10/10 (after prompt sharpening; first attempt 8/10 recorded above) |
| E2E `decision-capture.spec.ts` (fake provider: classifications, confirm 1 created w/ provenance + DRAFT, recommendation absent from register, viewer extract 201/confirm 403, outsider 404, anon 401, panel UI flow) | pass                                                                    |
| Typecheck 21/21; shared/ai-core/API/web builds                                                                                                                                                                       | pass                                                                    |

## 4. Honest deferrals

No automatic source connectors (meeting-minutes ingestion, chat import, canvas discussion sync) — capture is paste-text/manual in v1; source kinds are contract-ready for connectors later. Related-entity linking is id-reference-only from the supplied context (no fuzzy title matching). Dedup against existing decisions is prompt-context only (model sees existing titles/ids); a deterministic duplicate check belongs with the repository wave. Extraction confidence is model-reported, uncalibrated.
