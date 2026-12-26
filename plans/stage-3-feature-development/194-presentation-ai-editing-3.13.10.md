# 194 — Wave 3.13.10: AI Slide Editing

Status: COMPLETE 2026-12-26. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.10.

## MCP evidence (this wave)

- Serena (`user-serena`): METRIC element schema read before fake
  design; diagnostics clean `{}` on editing.ts, editing-prompt.ts,
  editing.service.ts, presentations-workspace.tsx, ai-core index.ts.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed unit output; detached
  typecheck/E2E logs under `brag-output/work/req313-w10*.log`.

## §1 Verdict

Slides can be edited by instruction: the model returns typed
operations (never a raw payload), the server validates and
applies them atomically — one bad op rejects the whole edit with
nothing written — and persists as one slide + deck version bump.
Results carry the pre-edit state, so the studio's Undo restores
the slide (and theme) through the normal version-checked APIs.

## §2 Design

- Shared `presentations/editing.ts`: discriminated op union
  (set-text, add-element, remove-element, move-element,
  set-layout, set-theme), strict input/output/result schemas,
  and pure `applySlideEditOps` — works on a copy, enforces
  optional selection scope for modifications, rejects unknown/
  duplicate/out-of-scope/non-TEXT targets and out-of-bounds
  results (reusing the generation validator), re-slots on
  set-layout, and surfaces set-theme as a deck-theme change.
- Prompt (`presentations-editing-prompt.ts`): typed-ops shape
  block; delimited INSTRUCTION; element anchoring lines
  `- [id] (KIND) "text"`; Reference lines from slide references;
  marker `PRESENTATION_EDIT_JSON_REQUEST` LAST.
- Service (`PresentationsEditingService`): deck/slide scoped
  loads (slide must belong to deck, else 404), member authz,
  bounded-repair `runStructured`, atomic pure apply (errors →
  400 before any write), slide version-checked write + one deck
  bump (revision `ai-edited`, audit `presentation.updated`).
  Route `POST /presentations/:id/slides/:slideId/ai-edit`.
- ai-core fake: ops derived from instruction (explicit
  "title to <text>" clause, metric ask bound to the first listed
  reference, layout keywords); `MALFORMED_OP` forces a
  semantically invalid op for rejection tests.
- Web: inspector AI EDIT section (instruction input, Apply AI
  edit scoped to the selected element when one is selected,
  Undo AI edit restoring previous elements/layout/theme).

## §3 Gates

| Gate                                                              | Result                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                              | PASS 38/38 (5 editing fixtures: happy apply + input immutability, atomic rejections, scope enforcement, layout/theme ops, strict input)                                                                     |
| API units (editing prompt)                                        | PASS 7/7 (with generation prompt suite)                                                                                                                                                                     |
| Shared + ai-core + API + web builds                               | PASS                                                                                                                                                                                                        |
| Typecheck (turbo)                                                 | 21/21                                                                                                                                                                                                       |
| E2E `presentation-edit.spec.ts`                                   | PASS (MALFORMED_OP → 400 with slide version/elements unchanged; UI instruction renames title to "Launch Narrative" and adds METRIC bound to the seeded requirement; Undo restores 2 elements + "Old title") |
| E2E `presentation-generate.spec.ts`                               | PASS (regression)                                                                                                                                                                                           |
| Serena diagnostics (editing, prompt, service, workspace, ai-core) | Clean `{}`                                                                                                                                                                                                  |

## §4 Deferrals

- Diff preview before apply (ops apply immediately; summary + undo cover review): deferred to advanced UX (3.13.22).
- Visual element renderers for bound kinds: Wave 11 (3.13.11).
- Evidence management UI: Wave 12 (3.13.12).
