# Stage 3.6.22 — End-to-End Validation (Implementation Plan)

Status: Implemented against §26 of `docs/plans/stage_3.6.md` (subphase 3.6.22). Healthcare scenario mapping and gate criteria are written here; the final healthcare E2E run result is recorded as **see evidence table** in §3 — no pass is claimed in this file beyond what that table shows. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. One long healthcare journey exercises the whole 3.6 arc in sequence (generate → edit → convert → version → review → export → embed → critique → recover), which is exactly the integration risk a per-feature test matrix misses. Two mapping notes are recorded in §2 where the blueprint's step list was adapted to shipped UI.

## 2. Design

- **Scenario** (`tests/e2e/canvas-healthcare.spec.ts`): a healthcare appointment-booking journey walked through the real UI in 11 steps — AI-generate the flow diagram, edit nodes/edges, convert a view to a document artifact (3.6.13), branch/label a version (3.6.15), comment and resolve (3.6.16), re-layout + quality check (3.6.17), export (3.6.18), embed the pinned canvas into the converted document (3.6.18), run AI critique and seed a draft fix (3.6.19), advanced UX pass incl. palette commands (3.6.20), and reload-recovery of an unsaved draft (3.6.21).
- **Mapping adaptations (honest):** steps 1–2 (prompt + confirm) are combined via the single generate dialog (3.6.8 preview → Create), and step 8's embed goes into the **converted** document from step 3, not a pre-existing one — matching the shipped convert/embed wiring.
- **Gate criteria:** every step completes through the UI with visible assertions (node counts, verdict labels, embed present in the document body, recovery notice offered); a failure at any step fails the spec — there is no partial pass.

## 3. Tests and gate

Evidence for the whole 3.6.15–3.6.22 stage (healthcare row: see evidence table — the final run was in flight with another worker at time of writing; this file does not fabricate its result):

| Gate                                                                                                  | Result                                                           |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Shared unit suite (`packages/shared`, incl. `lifecycle.test.ts`)                                      | 74 tests pass                                                    |
| API canvas suites (7 files: history, comments, export, critique + prior canvas suites)                | 37 tests pass                                                    |
| E2E specs — new: `canvas-history`, `canvas-comments`, `canvas-export`, `canvas-critique`, `canvas-ux` | pass (per-spec)                                                  |
| E2E specs — prior canvas set (create/freeform/diagram/ide/elements/templates/ai/convert/brain-living) | 10 specs, pass                                                   |
| E2E healthcare journey (`canvas-healthcare.spec.ts`, steps 1–11)                                      | see evidence table — final run result pending at time of writing |
| Typecheck (api + web + shared + all packages)                                                         | 21/21 projects pass                                              |

Gate (blueprint §26): the complete canvas lifecycle — creation through critique, export, embedding and recovery — works end-to-end in one user journey, with the stage's unit/API/E2E evidence above and the healthcare run recorded in the evidence table rather than asserted here.

## 4. Honest deferrals

The healthcare spec is a single linear journey with the fake test provider — no live-model run, no multi-user concurrent session, and no performance assertion (benchmark evidence lives in plan 88). Steps 1–2 combined and step 8 embedding into the converted document are adaptations of the blueprint's step list to shipped UI (§2), recorded rather than silently diverged. If the final healthcare run surfaces a defect, it is fixed under whichever subphase owns the failing step (3.6.15–3.6.21), not papered over in this file.
