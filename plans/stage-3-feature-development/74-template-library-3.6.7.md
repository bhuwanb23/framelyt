# Stage 3.6.7 — Diagram Template Library (Implementation Plan)

Status: Implemented against §7.7 of `docs/plans/stage_3.6.md` (subphase 3.6.7), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the placement decision recorded: builders live in `packages/shared/src/canvas/` (not `apps/api/src/canvas/templates/`) so the web gallery renders previews from the exact same pure functions the API instantiates — one source of truth, zero preview drift. The API still owns instantiation and validation; templates can never bypass the save path.

## 2. Design

- **Builders (shared, pure, deterministic ids):** `template-helpers.ts` (node/sticky/text/frame/connection constructors + layout application); `templates-flows.ts` (user journey with emotion stickies, user flow with decision+recovery loop, process flow with rework loop, decision tree); `templates-maps.ts` (feature dependency map, product architecture, stakeholder radial map, hand-placed service blueprint lanes); `templates-strategy.ts` (opportunity solution tree, hand-placed customer experience map, radial mind map, impact–effort matrix with frame + quadrant labels). `template-builders.ts` is the registry (`CANVAS_TEMPLATES`, `getCanvasTemplate`, `canvasTemplateSummaries`) — 12 entries with id/title/description/canvasType/rendererType.
- **API:** `CanvasService.listCanvasTemplates` (project-access enforced) and `instantiateFromTemplate` (unknown id → 400; otherwise creates through the normal `createCanvas` path so the document passes schema + graph validation and lands as revision 1). Routes: `GET /projects/:id/canvases/templates`, `POST /projects/:id/canvases/from-template`, both behind AuthGuard with Zod-validated bodies. Supporting refactor: row/DTO/audit helpers extracted to `canvas-mapper.ts` (service back under the line rule at 340).
- **Gallery (`template-gallery.tsx`, 251):** modal opened from the Explorer ("From template" beside New canvas/New diagram) and the studio toolbar ("Templates"). Cards show mini-SVG previews rendered from builder output (bounds-fitted viewBox, simplified glyphs, center-to-center connection lines); selecting a card sets the title prompt (pre-filled with the template name, user-editable); Create instantiates via the API and opens the new tab. Escape/overlay-click closes.
- **Web client:** `listCanvasTemplates` + `instantiateCanvasFromTemplate` wrappers.

## 3. Tests and gate

- **Unit:** `template-builders.test.ts` (17 tests) — registry integrity (12 unique), every builder schema-valid + graph-valid (`validateCanvasDocument` empty), connection presence where implied, determinism, mind-map centering. API `canvas.service.test.ts` grows to 10 tests: twelve summaries listed, user-journey instantiation lands as DIAGRAM artifact rev 1 with elements+connections, unknown id 400 with nothing persisted, outsider blocked.
- **E2E** (`tests/e2e/canvas-templates.spec.ts`): unknown template POST → 400; Explorer gallery shows 12 cards; create "Journey Map" from the user-journey template → structured editor with 6 nodes/5 connections → rename first node in the inspector → autosave → reload → edit persists.
- Full regression: all 5 canvas specs + existing `research-workspace.spec.ts` pass; shared suite 55/55; API canvas suite 10/10; turbo typecheck 21/21; ESLint clean on touched trees; every new/touched file ≤ 400 lines (tracker rows 3.6.1–3.6.7 added).

Gate (blueprint §7.7): each of the 12 templates instantiates to a valid, editable canvas; E2E creates a user journey from the gallery and edits a node — proven above.

## 4. Honest deferrals

Template variables are title-only (per-node prompts and user-custom templates are future work; builders take no parameters today by design). Gallery previews are simplified glyphs, not full-fidelity element renders. No template→AI generation bridge (3.6.8+). The 256 KB revision cap still bounds single documents (object-storage follow-up unchanged).
