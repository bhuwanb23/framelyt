# Stage 3.7.1 — Ideation Studio Architecture & Contracts (Implementation Plan)

Status: Implemented against §5 of `docs/plans/stage_3.7.md` (subphase 3.7.1). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with one deliberate sharpening: the six studio modes (Explore, Brainstorm, Challenge, Compare, Validate, Develop) are **not** six new AI systems (blueprint §2). They are structured-generation surfaces on the existing `AiGatewayService` with the inherited preview → approve → apply pattern, exactly like 3.4 documents and 3.6 canvas. Service contracts are expressed as shared zod schemas so the API, web, and fake provider agree on one shape.

## 2. Design

- **Domain boundary** (`packages/shared/src/ideation/`): `core.ts` (idea/concept/branch/variant DTOs, statuses, lifecycle transitions), `uncertainty.ts` (assumptions, hypotheses, experiments, evaluations, decisions, revisions, comments), `ai.ts` (structured outputs for every AI surface + the deterministic priority ranker), `events.ts` (domain event names), barrel `ideation.ts` re-exported from the shared index. Each file ≤ ~350 lines.
- **Lifecycle** (3.7.2): `RAW → EXPLORING → STRUCTURED → UNDER_REVIEW → VALIDATING → SELECTED/REJECTED → ARCHIVED`, encoded as `IDEA_STATUS_TRANSITIONS`; illegal moves are rejected by the service with a 400.
- **Service contracts** (blueprint §5): `createIdea`, `exploreIdea`, `generateAlternatives`, `evaluateConcept`, `createValidationPlan`, `convertConcept` — every one takes the authz context and (for writes) a `version` check; contracts live in shared so routes and UI share them.
- **Domain events**: `idea.created`, `idea.updated`, `concept.generated`, `concept.evaluated`, `concept.selected`, `hypothesis.created`, `experiment.proposed`, `idea.converted` — carried by the existing audit plumbing (`AuditEvent` rows), no new event bus.
- **Deterministic fake provider** markers (`IDEATION_CLARIFY_JSON_REQUEST` etc. in `packages/ai-core`) keep CI specs deterministic; compare extracts concept ids and criteria from the service prompt, mirroring the canvas quality-block pattern.

## 3. Tests and gate

| Gate                                                             | Result                                     |
| ---------------------------------------------------------------- | ------------------------------------------ |
| Shared build + exports (`ideation.js` in `packages/shared/dist`) | pass                                       |
| ai-core suite (16 tests, incl. new marker branches)              | pass                                       |
| API build with `IdeationModule` registered                       | pass                                       |
| Typecheck                                                        | per-wave (`pnpm exec turbo run typecheck`) |

## 4. Honest deferrals

No new `ProductEntity.type` values (locked decision): concepts link out to brain entities and artifacts instead. Event _subscribers_ do not exist yet — producers write audit rows only; anything needing reactivity (stale-evidence surfacing, 3.7.15) is computed deterministically at read time.
