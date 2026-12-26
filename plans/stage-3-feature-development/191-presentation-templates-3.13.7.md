# 191 — Wave 3.13.7: Presentation Templates

Status: COMPLETE 2026-12-24. Blueprint §6–§7 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.7.

## MCP evidence (this wave)

- Serena (`user-serena`): `createPresentation` / `addSlide` service
  bodies read before designing; diagnostics clean `{}` on
  templates.ts, presentations.service.ts, presentations.controller.ts,
  presentations-workspace.tsx, lib/api/presentations.ts.
- Headroom: not needed (no bulk payloads this wave).
- RTK: `rtk vitest run` collapsed shared output; detached
  typecheck/E2E logs under `brag-output/work/req313-w7*.log`.

## §1 Verdict

Users can start from five storyboard templates (investor pitch,
executive status, roadmap review, retrospective, launch): the
gallery in the studio create flow instantiates a real deck —
server-side layout application, template theme applied, speaker
notes included — ready to edit. Unknown template ids are rejected
by schema validation (400).

## §2 Design

- `packages/shared/src/presentations/templates.ts`: strict
  template schema (id enum, themeId, 3–30 slides, unique element
  ids per slide enforced), five skeletons authored as
  role-ordered placeholder elements, and
  `instantiatePresentationTemplate` which runs every slide
  through `applyLayout`. The strict
  `createFromTemplateInputSchema` lives here (not core.ts) to
  avoid a core→templates→deck→core import cycle.
- API: `POST /projects/:id/presentations/from-template`
  (member, archived-project conflict — same guards as create).
  Service creates the deck (DRAFT, template themeId + templateId),
  writes the created revision, creates each SLIDE row from the
  instantiated spec, then one `bumpDeck` records the full slide
  list; audit `presentation.created` carries templateId +
  slideCount.
- Web: `createPresentationFromTemplate` client fn; navigator
  create flow gained a "Presentation template" select + "Create
  from template" button (title required, template required).

## §3 Gates

| Gate                                                                   | Result                                                                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                                   | PASS 26/26 (4 template fixtures: schema/theme sanity, every template instantiates valid+in-bounds, pitch arc order, strict input)           |
| Shared + API + web builds                                              | PASS                                                                                                                                        |
| Typecheck (turbo)                                                      | 21/21                                                                                                                                       |
| E2E `presentation-template.spec.ts`                                    | PASS (unknown id → 400; UI create from PITCH: 6 slides, stage "Investor Pitch", API themeId EXECUTIVE, first slide TITLE, metrics guides=5) |
| E2E `presentation-studio.spec.ts`                                      | PASS (regression)                                                                                                                           |
| Serena diagnostics (templates, service, controller, workspace, client) | Clean `{}`                                                                                                                                  |

## §4 Deferrals

- Live ROADMAP/METRIC bindings in template slides: Wave 11 (3.13.11) — templates use SHAPE placeholders in media slots until then.
- AI outline/generation flows: Waves 8–9 (3.13.8–9).
