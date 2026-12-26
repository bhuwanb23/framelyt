# 200 — Wave 3.13.15: Speaker Notes & Communication Intelligence

Status: COMPLETE 2026-12-26. Blueprint §19 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.15.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on notes
  service and speaker-notes panel.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed output (shared PASS 53, API
  PASS 25); detached logs `brag-output/work/req3132-w15*.log`.

## §1 Verdict

Speaker notes are generated strictly from what is actually on the
slides: one grounded entry per slide (unknown or missing slide
ids are rejected wholesale), persisted into each slide's
`speakerNotes`, with a deck-level pack (executive summary, Q&A
prep, rehearsal checklist) and a pure timing model showing
per-slide and total durations against the target.

## §2 Design

- Shared `presentations/notes.ts`: strict input/output/result/
  pack schemas; pure helpers `estimateTextSeconds` /
  `estimateSlideNotesSeconds` (~150 wpm), `findUnknownNotesSlideIds`
  / `findMissingNotesSlideIds`. Additive `notesPack` on the deck
  payload schema.
- API `PresentationsNotesService`: member authz, per-slide
  context built server-side from actual elements + references,
  delimited SLIDES block with `Slide:`/`durationMinutes=` anchors,
  marker `PRESENTATION_NOTES_JSON_REQUEST` LAST, bounded-repair
  `runStructured`, exact-set slide-id validation, version-checked
  per-slide writes + one deck bump (revision `notes-generated`).
  Route `POST /presentations/:id/speaker-notes`.
- ai-core fake: one entry per `Slide:` line; the deck-title bait
  token `MISS_SLIDE` drops an entry so the grounding validator
  has a real rejection to prove.
- Web `speaker-notes-panel.tsx`: audience/duration/tone controls,
  timing readout vs target, executive summary, Q&A, checklist;
  per-slide notes surface in the existing presenter panel after
  the workspace reload.

## §3 Gates

| Gate                                 | Result                                                                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts` | PASS 53/53 (3 notes fixtures: timing model, grounding split, strict input)                                                                                    |
| API units (`src/presentations`)      | PASS 25/25 (3 notes-prompt tests: marker-last, delimited slides, grounded-shape rules)                                                                        |
| Typecheck (turbo)                    | 21/21                                                                                                                                                         |
| E2E `presentation-notes.spec.ts`     | PASS (5-minute exec notes: both slides addressed + timings sum to target math, notes persisted on slides, MISS_SLIDE bait 400, UI panel timing/Q&A/checklist) |
| Serena diagnostics (service, panel)  | Clean `{}`                                                                                                                                                    |

## §4 Deferrals

- Reading the persisted pack back after reload (Q&A/checklist
  display is session-scoped; per-slide notes persist): small
  follow-up in advanced UX (3.13.22).
- Rehearsal timing practice mode (countdown): presentation mode
  wave (3.13.21) owns the timer.
