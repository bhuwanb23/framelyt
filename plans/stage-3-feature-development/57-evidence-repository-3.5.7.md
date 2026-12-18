# Stage 3.5.7 — Evidence Repository (Implementation Plan)

Status: Implemented against §"Subphase 3.5.7" of `docs/plans/stage_3.5.md`
(subphase 3.5.7). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The hierarchy is enforced by storage: raw material stays in
`ResearchSource` (3.5.6 snapshot/excerpt), claims are separate
`ResearchClaim` rows tied to one source, evidence rows link findings to
sources and optional claims with the exact excerpt, and findings remain
human-approved statements. AI claim extraction is validated against the
captured source text, so an ungrounded quote is dropped, never stored.
Review is append-only in `ResearchClaimHistory`.

## 2. Requirements

Source library, evidence excerpts, claim extraction, claim-to-source
linking, duplicate claim detection, conflicting evidence, source
comparison, evidence review, evidence history. Claim states: Supported,
Partially supported, Unverified, Contradicted, Outdated. Acceptance:
users can inspect every important finding and navigate to the evidence
used to produce it.

## 3. Implemented (Dec 18, 2026)

- **Migration** `20261218160000_stage356_research_sources_evidence`:
  `research_claims` (session, source, text, quote, status, origin USER |
  AI_EXTRACTED, normalizedText, creator, timestamps), `research_claim_history`
  (claim, action, fromStatus, toStatus, note, actor, timestamp), and
  `research_evidence` gains optional `claimId` and `excerpt` (unique
  finding+source dropped so multiple claims per source can be linked).
- **Shared contracts** (`packages/shared/src/research.ts`): claim status
  enum (`SUPPORTED`, `PARTIALLY_SUPPORTED`, `UNVERIFIED`, `CONTRADICTED`,
  `OUTDATED`), origin enum, claim DTO, add/edit/review inputs, history DTO,
  extraction result schema, repository DTO (sources, claims, finding
  details with evidence, duplicate groups, conflicts), source comparison
  DTO, finding `claimIds` + `createResearchFindingInput.claimIds`.
- **AI test provider** (`packages/ai-core/src/index.ts`): deterministic
  `RESEARCH_CLAIM_EXTRACTION_JSON_REQUEST` handler returns candidate claims
  built only from sentences copied out of the supplied source text.
- **Evidence service** (`apps/api/src/research/research-evidence.service.ts`):
  - `GET/POST /research/:id/claims` list and add claims (member+ write);
    a quote must appear in the captured snapshot/excerpt, else 400.
  - `POST /research/:id/sources/:sourceId/extract-claims`: calls
    `AiGatewayService.generateStructured`, validates output strictly,
    drops ungrounded quotes, skips duplicate normalized claims, stores
    claims as AI_EXTRACTED / UNVERIFIED with CREATED history; returns
    `{ claims, skipped }`. No content -> 400.
  - `PATCH /research/:id/claims/:claimId`: edit text/quote/status with
    UPDATED / STATUS_CHANGED history entries (quote re-validated).
  - `POST /research/:id/claims/:claimId/review`: review note + optional
    status change -> append-only REVIEWED history entry.
  - `GET /research/:id/claims/:claimId/history`: ordered history.
  - `GET /research/:id/evidence`: repository view (sources, claims,
    findings with evidence source/claim/excerpt, duplicate claim groups by
    normalized text, conflicts = claims or findings marked CONTRADICTED).
  - `GET /research/:id/sources/compare?ids=a,b`: side-by-side 2–5 sources
    with their claims; wrong count or foreign source -> 400.
  - Audit: `research.claim.created/updated/reviewed`, `research.claims.extracted`.
- **Findings** (`ResearchService`): `POST /research/:id/findings` accepts
  `claimIds`; each linked claim becomes an evidence row with its source and
  quote excerpt (existing `sourceIds` links stay). Linked claims get a
  LINKED history entry; supported/contradicted findings need at least one
  evidence source from either path. Findings list/API include `claimIds`;
  save-to-brain includes quote excerpts in the DRAFT insight summary.
- **Web** (`research-workspace.tsx`): Evidence repository section with claim
  count, duplicate groups, conflicts, claim form (source, text, grounded
  quote), claim cards (status, origin, quote, source, status select, review
  note, Review, History), "Extract claims" on captured sources, source
  comparison (select 2+ sources, side-by-side metadata + claims), source
  "Inspect source" snapshot view, finding form "Evidence claims" checkboxes,
  finding cards showing claim quotes with source and an "Inspect evidence"
  button that opens the source content.

## 4. Verification

- API `Subphase 3.5.7` test with fake fetch (no network): grounded
  extraction (quotes present in snapshot, AI_EXTRACTED / UNVERIFIED),
  repeat extraction skips duplicates, user claim + grounded quote, fabricated
  quote 400, unknown source 400, status edit -> CONTRADICTED, review ->
  SUPPORTED with note, finding linked via `claimIds` (sourceIds + claimIds
  derived, evidence row keeps claimId + quote excerpt), bad claim link 400,
  save-to-brain summary contains quote, repository shape (sources, claims,
  finding evidence, duplicate group, conflict), history actions
  CREATED/REVIEWED/LINKED with note, source compare (valid, wrong count,
  foreign source), viewer read-only 403, outsider 404.
- E2E research workspace extended: manual source shows MANUAL status and
  indexed chunks, inspect source content, add claim, extract AI claim,
  review claim with note + history, compare two sources, finding links a
  claim and shows the claim quote with source title.
- Typecheck, lint, builds pass.

## 5. Remaining limits

- Conflict detection is explicit: claims/findings marked CONTRADICTED are
  reported; semantic contradiction detection across sources is not built.
- Duplicate detection is exact normalized-text matching (no fuzzy/semantic
  similarity yet).
- Live AI provider must return valid extraction JSON; ungrounded quotes are
  dropped, and invalid output is refused.
- Claims are not automatically created by the autonomous runtime; agent
  execution and coverage evaluation arrive in 3.5.8+.
