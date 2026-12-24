# 185 — Wave 3.13.1: Presentation Architecture & Domain Contracts

Status: COMPLETE 2026-12-24. Blueprint §5 (stage_3.13.md lines 171–248).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.1.

## MCP evidence (this wave)

- Serena (`user-serena`, live): `initial_instructions` (project
  `framelyt` activated) + `get_symbols_overview` on
  `decisions/core.ts`, artifacts/canvas/product-brain modules,
  editor registry; `find_symbol parseEntityPayload` in
  `product-brain.ts`; diagnostics clean on the new contract file.
- Headroom (`user-headroom`, 0.46): audit dumps were small (overview
  JSON only) — no compression needed this wave; stats/token proof
  recorded at stage start (35–40% on structured JSON blobs).
- RTK: `rtk vitest run` for unit gate (hook unregistered on this
  host — explicit prefix only, per token-efficiency.mdc correction).

## §1 Verdict

Presentation domain contracts are frozen following the blueprint:
hybrid storage decision recorded (PRESENTATION/SLIDE ProductEntity
payloads, Artifact Engine persistence/revisions, Product Brain owns
canonical facts), statuses/transitions/events fixed, and the
`PresentationService` contract expressed as typed inputs + DTOs.
No service implementation yet (Wave 2).

## §2 Audit findings (3.13.1.1)

- `ArtifactsModule`, `CanvasModule`, `ProductBrainModule`,
  `DocumentsModule`, `DecisionsModule`, `GraphModule` all exist and
  are registered in `apps/api/src/app.module.ts` — presentations join
  as `PresentationsModule` beside Decisions/Graph.
- Strict payload parsing funnels through `parseEntityPayload` →
  `entityPayloadSchema` discriminated union in
  `packages/shared/src/product-brain.ts` (Wave 2 registration point).
- Editor registry (`apps/web/src/components/ide/editor/registry.ts`)
  exposes `EDITOR_REGISTRY` + `resolveEditorKind` +
  `FUTURE_EDITOR_LABELS` — Wave 3 promotion point.
- AI structured generation lives in `packages/ai-core` with
  marker-based fake branches (Decisions precedent) — Waves 8–10
  reuse `runStructured` + delimited prompts.

## §3 Contracts landed (`packages/shared/src/presentations/core.ts`)

- `PRESENTATION_ENTITY_TYPES`, slide canvas constants (1280×720).
- `presentationStatusSchema` (DRAFT/IN_REVIEW/APPROVED/PUBLISHED/
  ARCHIVED) + transition table + action→target map.
- `presentationEventKindSchema` — the 7 blueprint events.
- Element kinds enum (10) + shared geometry base schema;
  `slideReferenceSchema` (entity id/type + captured version stamp).
- Strict inputs: create/update/transition/generate/list-query.
- DTO schemas: `PresentationDto`, `SlideSummaryDto`,
  `PresentationRevisionDto`, `PresentationExportJobDto` (export
  execution deferred to 3.13.20) + `PresentationServiceContract`
  interface with actor-context + expectedVersion conventions.
- Barrel `packages/shared/src/presentations.ts` exported from the
  shared index (no name collisions — shared typecheck/build green).

## §4 Gates

| Gate                                 | Result                      |
| ------------------------------------ | --------------------------- |
| Shared units `presentations.test.ts` | 7/7 PASS (`rtk vitest run`) |
| Shared build (`tsc`)                 | PASS                        |
| Serena diagnostics `core.ts`         | Clean `{}`                  |

## §5 Deferrals

- Full slide/element payload schemas + persistence: Wave 2 (3.13.2).
- Layouts (3.13.5), themes (3.13.6), templates (3.13.7) schema/files.
- Events are constants only until the emitting actions exist
  (generation Wave 9, stale-reference Wave 12+).
