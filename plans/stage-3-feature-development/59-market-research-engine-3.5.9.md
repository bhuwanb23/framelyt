# Stage 3.5.9 — Market Research Engine, lean-complete (Implementation Plan)

Status: Implemented against §"Subphase 3.5.9" of the Research Runtime &
Engines plan. Tracker: `docs/07-development-plan/03-progress-tracker.md`.
Parent plan: `.cursor/plans/research_runtime_&_engines_7a6208eb.plan.md`.

## 1. Verdict on the written plan

Sound. Lean-complete means: blueprint template + typed DTOs + deterministic
synthesis from grounded session claims. No external market data beyond what
connectors/acquisition captured, no scheduled refresh — each generation is
an on-demand snapshot validated server-side.

## 2. Requirements

Every sizing figure typed `PUBLISHED` (claim/source cited), `CALCULATED`
(formula + traced inputs, server-recomputed), `ASSUMPTION`, or
`UNSUPPORTED`. Figures without provenance are downgraded by the server,
never silently trusted or invented.

## 3. Implemented (Dec 18, 2026)

- **Shared contracts** (`packages/shared/src/research.ts`):
  `marketSizingFigureSchema` (tier TAM/SAM/SOM, type, amount, currency,
  claimId, sourceId, formula, inputs[]), `marketSizingInputSchema`
  (CLAIM/SOURCE/ASSUMPTION tracing), `marketReportSchema` (landscape,
  segments, geography, trends, growthDrivers, barriers, regulatory,
  opportunity, sizing), market analysis DTO + generate request.
- **Migration** `20261218170000_stage359_research_analyses` (additive):
  `research_analyses` snapshot table (`sessionId` cascade, `kind`,
  nullable `runId` set-null, `reportJson`, `createdBy`) shared with 3.5.10.
- **MARKET blueprint seeding** (`research.service.ts` `generatePlan`):
  MARKET sessions get six deterministic steps (landscape → segmentation →
  TAM/SAM/SOM sizing → drivers/trends → barriers/regulation →
  opportunity) with preserved gateway summary/scope/budget/queries and
  added sizing coverage criteria. Other capabilities unchanged.
- **Engines service** (`research-engines.service.ts`):
  `POST /research/:id/market-analysis` catalogues non-OUTDATED claims +
  sources, calls the gateway (`RESEARCH_MARKET_JSON_REQUEST`), strictly
  validates output, then enforces provenance: PUBLISHED figures must cite
  a session claim/source or are downgraded to UNSUPPORTED (amount nulled);
  CALCULATED figures must have fully traced inputs and their amount is
  recomputed as the input product; section claimIds are filtered to real
  session claims. Validated snapshots persist in `research_analyses`
  (kind MARKET); `GET` list/get-by-id included. No claims → 400, nothing
  fabricated. Foreign runId → 400.
- **AI test provider** (`packages/ai-core`): deterministic fake market
  handler — TAM PUBLISHED citing the first catalogued claim, SAM
  CALCULATED with a deliberately wrong amount (server must recompute
  10000 × 120), SOM UNSUPPORTED.
- **Web** (`research-workspace.tsx`): Market analysis section (MARKET
  sessions) with Generate button, snapshot picker, sizing table showing
  per-figure type + provenance (claim text for PUBLISHED, formula + inputs
  for CALCULATED), segments/geography/trends/drivers/barriers/regulatory
  lists, opportunity, generated-at stamp.

## 4. Verification

- Unit `research-engines.service.test.ts` (12 tests): published kept
  (claim or source), fabricated published downgraded, amount-less
  published downgraded, calculated recomputed, exact calculated untouched,
  untraced CLAIM input downgraded, traced CLAIM input accepted, no-input
  calculated downgraded, assumption kept, unsupported nulled, report-level
  claimId filtering + tier normalization.
- API `Subphase 3.5.9` test: MARKET blueprint steps + coverage criteria,
  no-claims 400, grounded extraction, bad runId 400, TAM PUBLISHED with
  real claim/source ids, SAM recomputed to 1,200,000 with note, SOM
  UNSUPPORTED amount null, snapshot list/get round-trip, unknown id 404,
  viewer 403 on generate / 200 read, outsider 404.
- E2E research workspace extended: generate market analysis in UI →
  sizing table shows TAM PUBLISHED, recomputed SAM amount, UNSUPPORTED SOM.
- Typecheck, lint, builds pass.

## 5. Remaining limits

- Synthesis sees only captured session claims (≤40 catalogued); figures
  beyond that evidence are typed ASSUMPTION/UNSUPPORTED by construction.
- CALCULATED convention is the product of inputs (documented in the
  contract); other formulas must be expressed as input products.
- No scheduled refresh: snapshots are on-demand per generation.
