# Stage 3.6.19 — AI Visual Critique (Implementation Plan)

Status: Implemented against §23 of `docs/plans/stage_3.6.md` (subphase 3.6.19), lean-complete per locked decision (deterministic findings merged with AI findings; fixes go through the existing 3.6.9 preview → approve → apply pipeline). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and deliberately conservative: the critique is advisory by construction. Deterministic defects (3.6.17 codes) are merged with model findings, every report carries `CRITIQUE_DISCLAIMER`, and a "Draft fix" never touches the canvas directly — it seeds the 3.6.9 AI edit panel where the user previews and approves as usual.

## 2. Design

- **Model** (`CanvasQualityReport`, migration `20261219090200_stage3619_canvas_quality_reports`): persisted report rows per canvas/revision with merged findings. Same unshipped-migration `users`-table fix as 3.6.16 (original SQL referenced `"user"`; corrected in place before release — see plan 88 §4 for the combined incident record).
- **API** (`canvas-critique.service.ts`): deterministic `analyzeDiagramQuality` findings are stamped `det-<code>-<n>` and merged with AI findings obtained via the gateway (test-provider marker `CANVAS_CRITIQUE_JSON_REQUEST` added to ai-core `TestProvider`, same marker pattern as 3.6.8). Model findings naming unknown element ids are filtered out, and duplicate messages are deduped, so the report can never reference elements that do not exist. Every report carries `CRITIQUE_DISCLAIMER`. Resolving a finding persists on the latest report.
- **Web** (`canvas-critique-panel.tsx`): findings grouped by source (deterministic vs AI) with element anchors; "Draft fix" seeds the AI edit panel prompt — preview → approve → apply is unchanged (3.6.9).

## 3. Tests and gate

- **Unit/API:** API critique tests — 3 tests (deterministic + AI findings merged with `det-` ids, unknown-element AI findings filtered and messages deduped, resolve persists on the latest report); disclaimer asserted on every report.
- **E2E:** `tests/e2e/canvas-critique.spec.ts` (run critique → findings with disclaimer visible → Draft fix seeds the AI panel prompt).

Gate (blueprint §23): a canvas receives an honest, disclaimer-carrying critique whose fixes are drafts the user approves through the normal pipeline — proven above.

## 4. Honest deferrals

No auto-apply and no score/rating (findings only, by design — a numeric "quality score" would imply false precision). One AI pass per report; no multi-model voting or iterative re-critique loop. Resolution state lives on the latest report only (regenerating a report resets it). Image/screenshot-based visual critique is out of scope: the model critiques structure (labels, graph, layout codes), not pixels.
