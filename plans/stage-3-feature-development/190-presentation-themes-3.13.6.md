# 190 — Wave 3.13.6: Theme & Brand System

Status: COMPLETE 2026-12-24. Blueprint §6–§7 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.6.

## MCP evidence (this wave)

- Serena (`user-serena`): payload/DTO/update-input/service bodies
  read before designing; diagnostics clean `{}` on themes.ts,
  core.ts, slide-renderer.tsx, presentations-workspace.tsx,
  presentations.mappers.ts, presentations.service.ts.
- Headroom: not needed (no bulk payloads this wave).
- RTK: `rtk vitest run` collapsed shared output; detached
  typecheck/E2E logs under `brag-output/work/req313-w6*.log`.

## §1 Verdict

Decks have a theme: four built-in token themes (DEFAULT,
EXECUTIVE, MINIMAL, DARK), optional per-deck brand overrides
merged over the base at render time, and a renderer that paints
backgrounds, text, placeholders, guides, and shape radii from
tokens via CSS variables — explicit element styles still win.
Switching theme in the inspector persists on the deck and is
visible on stage and thumbnails immediately.

## §2 Design

- `packages/shared/src/presentations/themes.ts`: flat token
  schema (6 hex colors, heading/body font stacks, heading/body
  sizes, radius, spacing; strict, hex-bounded), theme schema,
  built-ins, `getPresentationTheme` / `isPresentationThemeId` /
  `resolvePresentationTheme` (unknown/null → DEFAULT base;
  overrides merged, undefined ignored) and `themeCssVariables`
  (12 `--pres-*` properties).
- Storage: additive optional `themeOverrides` on deck payload
  (deck.ts), update input and DTO (core.ts); API mapper +
  service update pass it through version-checked. Existing rows
  parse unchanged (field optional/nullable).
- Web: `SlideRenderer` accepts `themeId`/`themeOverrides`,
  resolves tokens, sets `data-theme-id` + CSS vars + themed
  background on the container; TEXT inherits color/body-or-heading
  font (≥36px logical = heading) and body size unless styled;
  SHAPE radius from tokens (ELLIPSE stays 50%); placeholders and
  layout guides use surface/border/muted/accent tokens. Stage
  forwards deck theme; workspace inspector gained a
  "Presentation theme" picker persisting via `updatePresentation`.

## §3 Gates

| Gate                                                                     | Result                                                                                                                                          |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                                     | PASS 22/22 (5 theme fixtures: built-ins parse, fallback+override merge, strict overrides, CSS vars, payload/DTO round-trip)                     |
| Shared + API + web builds                                                | PASS                                                                                                                                            |
| Typecheck (turbo)                                                        | 21/21                                                                                                                                           |
| E2E `presentation-theme.spec.ts`                                         | PASS (DEFAULT→DARK switch: data-theme-id + computed rgb(15,23,42), API themeId persisted; brand override background rgb(16,16,16) after reload) |
| E2E `presentation-layout.spec.ts`                                        | PASS (regression)                                                                                                                               |
| Serena diagnostics (themes, core, renderer, workspace, mappers, service) | Clean `{}`                                                                                                                                      |

## §4 Deferrals

- Brand-override editing UI (overrides are API-settable this wave): deferred.
- Templates ship with a default themeId: Wave 7 (3.13.7).
- AI generation respects theme tokens: Wave 9 (3.13.9).
