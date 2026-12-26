# 193 — Wave 3.13.9: AI Slide Generation

Status: COMPLETE 2026-12-26. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.9.

## MCP evidence (this wave)

- Serena (`user-serena`): `bumpDeck` / `writeRevision` /
  `writeAudit` / `saveSlidePayload` bodies read before designing;
  diagnostics clean `{}` on generation.ts, generation-prompt.ts,
  generation.service.ts, deck.ts, narrative-outline-panel.tsx.
- Headroom: not needed (generation results are small structured payloads).
- RTK: `rtk vitest run` collapsed unit output; detached
  typecheck/E2E logs under `brag-output/work/req313-w9*.log`.

## §1 Verdict

Outlines become real slides: generation runs per outline slide
through the structured-AI pattern, validates element bounds and
ids, stamps evidence references at current entity versions,
layout-applies placement, and writes create-or-replace slides as
one deck version bump with a `presentation.generated` audit
event. Section regeneration replaces only that section's slides,
and a per-section generation key makes retries replay instead
of duplicating.

## §2 Design

- Shared `presentations/generation.ts`: strict input
  `{outline, sectionId?, slideIds?, generationKey?}`, result DTO
  (per-slide created/replaced/existing), pure validators
  `validateGeneratedSlideElements` (bounds + duplicate ids) and
  `stampSlideReferences` (captured versions; unknown ids reported).
  Additive payload fields: deck `generationKeys`, slide
  `outlineSlideId`.
- Prompt (`presentations-generation-prompt.ts`): element shape
  block in system prompt (kinds, 1280×720 bounds rule); meta
  lines (Outline slide:/Title:/Layout:/Intent:), delimited
  INTENT/TALKING_POINTS/entity snippets; marker
  `PRESENTATION_GENERATE_JSON_REQUEST` LAST.
- Service (`PresentationsGenerationService`): member authz;
  target resolution by section/slideIds (unknown → 400);
  idempotent replay when the scope key already ran; evidence
  grounding against same-project entities before any model call
  (fabricated → 400); per-slide bounded-repair generation;
  post-validation rejects out-of-bounds/duplicate element sets;
  linkage matching by payload `outlineSlideId` or element-id
  prefixes (`outline-title-<id>`, `gen-<id>-`) so Wave 8 accepted
  slides are replaced in place; single deck bump (revision +
  `presentation.generated` audit with slideCount/generationKey).
- ai-core fake: deterministic elements from prompt meta;
  `FORCE_OUT_OF_BOUNDS` in a slide title forces an off-canvas
  element for validator tests.
- Web: panel keeps the accepted outline and offers "Generate
  slide content" with a deterministic per-outline generation key;
  `generatePresentationSlides` client fn.

## §3 Gates

| Gate                                                          | Result                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                          | PASS 33/33 (4 generation fixtures: bounds/dup validator, reference stamping, strict input)                                                                                                                                                                    |
| API units (generation+narrative prompt, mappers)              | PASS 14/14                                                                                                                                                                                                                                                    |
| Shared + ai-core + API + web builds                           | PASS                                                                                                                                                                                                                                                          |
| Typecheck (turbo)                                             | 21/21                                                                                                                                                                                                                                                         |
| E2E `presentation-generate.spec.ts`                           | PASS (section-1 created=2 + deck v+1; ref stamped at requirement version; same-key replay existing + version unchanged; section-2 appends to 4; keyless regen replaced; FORCE_OUT_OF_BOUNDS → 400; fabricated evidence → 400; studio renders generated title) |
| E2E `presentation-narrative.spec.ts`                          | PASS (regression)                                                                                                                                                                                                                                             |
| Serena diagnostics (generation, prompt, service, deck, panel) | Clean `{}`                                                                                                                                                                                                                                                    |

## §4 Deferrals

- AI slide editing (typed ops): Wave 10 (3.13.10).
- Visual bindings (ROADMAP/METRIC/CHART/DIAGRAM renderers): Wave 11.
- Evidence panel/freshness UX: Wave 12 (refs already stamped here).
