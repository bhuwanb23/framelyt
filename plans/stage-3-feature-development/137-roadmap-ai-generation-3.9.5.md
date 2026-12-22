# Stage 3.9.5 — AI Roadmap Generation: Context-Aware Roadmap Drafts (Implementation Plan)

Status: Implemented against §9 of `docs/plans/stage_3.9.md` (subphase 3.9.5). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and its "critical behavior" is the design center: the model never decides whether a date is credible. Scheduling is computed server-side from live context (capacity plans exist AND estimates exist on approved requirements); when either is missing the preview is forced `scheduled=false` + `hypothetical=true` and milestone target dates are stripped before the client ever sees them — then apply re-enforces the same rule (hypothetical previews never persist dates), so even a hand-crafted apply payload cannot smuggle a fabricated commitment in.

## 2. Design

- **Context assembly (live reads):** approved baseline requirements (key/title/type/priority, ≤60), product goals (≤20), capacity-plan presence, estimate presence on approved requirements. Missing-input list is computed deterministically and merged (deduped) with the model's own list.
- **Generation:** established structured pattern — system rules + exact shape block, user prompt with marker `ROADMAP_GENERATE_JSON_REQUEST` last, bounded repair rounds (3 attempts), token cap 6000. Output: flat item list with `parentTitle` references, `requirementKeys` restricted to listed keys, milestones (dates only meaningful when scheduled), assumptions/risks/missingInputs.
- **Apply:** creates roadmap (assumptions/risks/missingInputs/hypothetical persisted on its payload), items resolved top-down by title, `IMPLEMENTS` links for known REQ keys (unknown keys ignored), milestones as MILESTONE items with dates only when scheduled and not hypothetical.
- **Fake provider:** deterministic branch emitting the unscheduled/hypothetical shape, extracting `REQ-###` keys and the `Focus:` line from the prompt tail — E2E asserts the honesty markers end-to-end.

## 3. Tests and gate

| Gate                                                                                                                                                   | Result                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| MiMo probe `req39-waveb-probe.mjs` — real-model preview (201, honesty flags, dates stripped) + apply (items created, milestone dates null)             | pass (19/19, generation ~21s) |
| E2E `roadmap-creation.spec.ts` — fake-provider preview shows Hypothetical + capacity missing-input; apply persists 4+ items, milestone targetDate null | pass                          |
| Acceptance gate: valid editable draft grounded in existing product data                                                                                | pass                          |

## 4. Honest deferrals

No candidate-schedule computation (dependency-aware dates are the 3.9.12 scheduling engine); estimates in the preview are advisory numbers the user confirms at apply, not commitments. Scenario comparison of generated alternatives is 3.9.13.
