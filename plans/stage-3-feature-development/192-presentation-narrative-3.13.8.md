# 192 — Wave 3.13.8: AI Narrative & Outline Engine

Status: COMPLETE 2026-12-24. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.8.

## MCP evidence (this wave)

- Serena (`user-serena`): decisions runStructured body + ai-core
  fake-branch chain read before designing; diagnostics clean `{}`
  on narrative.ts, narrative service, narrative prompt, outline
  panel, ai-core index.
- Headroom: not needed (outlines are small structured payloads).
- RTK: `rtk vitest run` collapsed unit output; detached
  typecheck/E2E logs under `brag-output/work/req313-w8*.log`.

## §1 Verdict

A deck can be outlined by AI from a goal: the server assembles
bounded, id-cited context from scoped project entities, the model
returns a sectioned outline (intent, talking points, suggested
layout, evidence ids per slide), and any citation outside the
assembled set rejects the whole outline. The studio panel lets
you generate, edit slide titles, and accept — creating real slides
through the Wave 2 APIs.

## §2 Design

- Shared `presentations/narrative.ts`: strict input schema
  (goal 10–2000, audience, slideCount 3–20, decision/requirement/
  roadmap id arrays capped at 10), outline DTO (sections → slides
  with intent/talking points/suggestedLayoutId/evidenceEntityIds),
  `flattenOutlineSlides`, and the pure fabricated-reference guard
  `findUnknownOutlineEvidenceIds`.
- Prompt (`presentations-narrative-prompt.ts`): JSON shape block
  in system prompt; goal + entity snippets in <<<LABEL>>> delimited
  untrusted blocks (3.11.23 pattern, delimiter spoofing stripped);
  meta lines (Goal:/Audience:/slideCount=, entity lines
  `- [id] (TYPE) title (vN, STATUS)`) for provider/test anchoring;
  marker `PRESENTATION_OUTLINE_JSON_REQUEST` LAST.
- Service (`PresentationsNarrativeService`): deck load + member
  authz; scoped context assembly (same-project DECISION/
  REQUIREMENT/ROADMAP rows only, bounded snippets); bounded-repair
  `runStructured` (3 attempts, decisions pattern); evidence
  validation → 400 on unknown citations. Route
  `POST /presentations/:id/narrative-outline`; module imports
  AiModule.
- ai-core fake: deterministic outline from prompt meta (slide
  count clamped 3–12, entity titles become slide titles, cites
  only listed ids); `FABRICATE_EVIDENCE` goal token forces a
  fabricated citation so tests prove rejection (bait convention).
- Web (`narrative-outline-panel.tsx`): goal/audience inputs,
  Generate → editable per-slide titles (global numbering) →
  Accept creates one layout-applied slide per entry (title +
  intent elements, talking points as speaker notes) with
  sequential version-checked addSlide calls.

## §3 Gates

| Gate                                                            | Result                                                                                                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                            | PASS 29/29 (3 narrative fixtures: parse/flatten, validator pass+flag, strict input)                                                               |
| API units (narrative prompt + mappers)                          | PASS 11/11 (marker-last, delimited blocks, entity line format, system rules, spoof stripping)                                                     |
| Shared + ai-core + API + web builds                             | PASS                                                                                                                                              |
| Typecheck (turbo)                                               | 21/21 (one test-file strictness fix en route)                                                                                                     |
| E2E `presentation-narrative.spec.ts`                            | PASS (API grounded outline cites seeded requirement; FABRICATE_EVIDENCE goal → 400; panel generate→edit→accept creates 8 slides, deck slideIds=8) |
| E2E `presentation-template.spec.ts`                             | PASS (regression)                                                                                                                                 |
| Serena diagnostics (narrative, service, prompt, panel, ai-core) | Clean `{}`                                                                                                                                        |

## §4 Deferrals

- Outline reorder UI (titles editable this wave): deferred.
- Source-scope pickers in the panel (API accepts ids; panel sends goal/audience only): follow-up.
- Slide generation from outline: Wave 9 (3.13.9).
