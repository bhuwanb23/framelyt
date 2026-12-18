# Stage 3.5.17 — Product Brain Integration (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.5.md` (subphase 3.5.17), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. 3.5.3 already shipped a single-finding `saveFindingToBrain` (DRAFT INSIGHT + evidence summary). 3.5.17 hardens it into the full integration workflow from the blueprint: bulk save, dedupe, supersession tracking, requirement/decision linking, opportunity import, and provenance as real Brain source references (the 3.5.3 version embedded provenance only as text in the payload).

## 2. Design

- **Shared contract** (`packages/shared/src/research/brain.ts`): bulk-save request/response with per-finding `CREATED|EXISTING` outcomes, link request/response, opportunity-import response.
- **Service** (`apps/api/src/research/brain/finding-brain.service.ts`, ≤ ~350 lines): the single-save logic moved here from `ResearchService` (the legacy route now delegates, behaviour preserved) and extended:
  - **Dedupe** (`brain-dedupe.ts`, pure): normalized-title match against existing INSIGHT entities in the project; a hit links the finding to the existing entity and attaches any new evidence sources instead of creating a copy.
  - **Provenance:** every evidence row attaches as a Brain source reference (`attachSource`), with `SUPPORTED` verification only when the source is trusted (PRIMARY/SECONDARY) _and_ an excerpt exists — otherwise `UNVERIFIED`.
  - **Supersession:** Brain relationship rules do not allow INSIGHT→INSIGHT `SUPERSEDES` edges (only DECISION may supersede), so a superseded entity id is recorded in the finding's notes + audit metadata rather than a fake edge.
  - **Linking:** `linkFinding` ensures the finding is saved, verifies the target exists in the same project/workspace and is of the requested kind (REQUIREMENT|DECISION, else 400), then creates `target -DERIVED_FROM-> insight` (allowed by Brain rules for both kinds). A duplicate link is idempotent (`alreadyLinked: true`); rule violations surface as errors.
  - **Opportunity import:** latest OPPORTUNITY snapshot → DRAFT `OPPORTUNITY` entities (payload `problem` + `upside` from solution direction/differentiation), deduped by title.
- **Critical rule:** no code path here creates an approved DECISION. Everything saved is a DRAFT insight/opportunity; links point _from_ human-owned requirements/decisions _to_ research insights.
- **Routes** (`research-brain.controller.ts`): `POST research/:id/findings/save-to-brain`, `POST research/:id/findings/:findingId/link`, `POST research/:id/opportunities/import-to-brain`.

## 3. Tests and gate

`brain/brain-dedupe.test.ts`: normalization collisions, dedupe hits/misses, empty titles. Gate: **an approved finding appears in the Product Brain with correct source relationships and provenance; a duplicate save is a no-op/update, never a second copy** — dedupe proven by unit tests, provenance/linking by typecheck + service paths (single-save behaviour unchanged).

## 4. Honest deferrals

Full decomposition of `research.service.ts` (sessions/plans/runs/sources) into per-domain services is deferred to the closeout audit's follow-up list — this subphase extracted the findings→Brain path (the part 3.5.17 touches) and left the rest behaviour-frozen. Supersession is notes+audit tracking, not a Brain edge (rule-forced, see above). Knowledge-index updates ride the existing Brain entity writes (3.5.6 ingestion pattern), no new index path.
