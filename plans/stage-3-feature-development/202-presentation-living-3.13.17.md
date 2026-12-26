# 202 — Wave 3.13.17: Living Presentations

Status: COMPLETE 2026-12-26. Blueprint §21 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.17.

## MCP evidence (this wave)

- Serena (`user-serena`): symbol overviews + targeted bodies
  (evidence resolve/write/bump, quality runStructured/loadSlides)
  before reads; diagnostics clean `{}` on living service, prompt,
  panel, controller.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed output (shared PASS 60, API
  PASS 31); detached logs `brag-output/work/w17-*.log`.

## §1 Verdict

Decks stay honest over time: a source change flags every citing
slide stale via the same captured-vs-current rule the evidence
badge uses. Refresh proposals are advisory before/after pairs —
the server attaches the real before-image itself, the AI returns
corrected elements, and a human accepts. Apply is two-phase
(validate all before-images, then version-checked writes), so a
409 never half-applies; accepted slides get their references
restamped to live versions and unrelated slides stay
byte-identical (proven in E2E).

## §2 Design

- Shared `presentations/living.ts`: strict stale-sweep report
  (`PresentationStaleSlide/Report`, reusing
  `slideReferenceDtoSchema`), `refreshProposalSchema` (reason,
  server `before`, AI `after`, stale references), empty
  proposals-input, `applyRefreshInputSchema` (per-slide
  slideId+elements+before), `applyRefreshResultSchema`.
- API `PresentationsLivingService`: `getStaleReport` (viewer),
  `requestRefreshProposals` (member; empty stale set returns
  `{proposals: []}` without an AI call; AI slideIds must be
  stale or 400; dedupe by slide), `applyRefresh` (member;
  duplicate slide 400, unknown slide 400, before mismatch 409,
  restamp refs, one deck bump + revision `living-refresh` +
  audit). Routes `GET /presentations/:id/stale`,
  `POST …/refresh-proposals`, `POST …/apply-refresh`.
- Prompt `presentations-living-prompt.ts`: delimited
  STALE_SLIDES block — `Slide:` anchors, `Stale reference: …
captured vX -> current vY`, live-source digests (600 chars),
  `Current elements (JSON):` per slide; marker
  `PRESENTATION_REFRESH_JSON_REQUEST` LAST. Marker checked
  against the fake's `CANVAS_REFRESH_JSON_REQUEST` branch — no
  substring collision.
- ai-core fake: splits sections on `Slide:` anchors, parses the
  elements JSON, suffixes text/title with `(updated to vN)` from
  the section's max current version.
- Web `living-panel.tsx`: mount-time stale sweep with out-of-date
  banner, Propose refreshes, per-proposal checkbox + before/after
  text diff + stale-ref list, Apply accepted refreshes (distinct
  aria labels from quality/notes panels).

## §3 Gates

| Gate                                 | Result                                                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared units `presentations.test.ts` | PASS 60/60 (3 living fixtures: report strictness, proposal before/after, apply input grounding)                                                                                |
| API units (`src/presentations`)      | PASS 31/31 (3 living-prompt tests: marker-last, delimited anchors/versions/elements, strict element-validated output)                                                          |
| Typecheck (turbo)                    | 21/21                                                                                                                                                                          |
| E2E `presentation-living.spec.ts`    | PASS (requirement v1→v2 flags slide A only; proposal before/after; tampered before 409; unknown slide 400; UI panel propose→apply; restamped refs; other slide byte-identical) |
| Regression                           | presentation-evidence + presentation-quality PASS                                                                                                                              |
| Serena diagnostics (4 files)         | Clean `{}`                                                                                                                                                                     |

## §4 Deferrals

- Deleted-source handling: `isSlideReferenceStale` treats a
  missing source as not-stale (evidence semantics); a dedicated
  broken-citation sweep can ride the hardening wave (3.13.23).
- Scheduled/background refresh checks: UX wave (3.13.22) owns
  the Agent Workspace ops feed; sweep is on-demand here.
