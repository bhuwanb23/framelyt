# Stage 3.6.8 — AI Diagram Generation (Implementation Plan)

Status: Implemented against §12 of `docs/plans/stage_3.6.md` (subphase 3.6.8), lean-complete per locked decision (preview → confirm → normal create path). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's "editable structure, not an image" requirement is enforced structurally: the model returns keyed nodes/edges only, and the server assembles, lays out, and graph-validates the document — raw element JSON from a model is never trusted.

## 2. Design

- **Shared contracts** (`packages/shared/src/canvas/ai.ts`): `generateDiagramRequestSchema`, `generatedDiagramOutputSchema` (keyed nodes/edges + assumptions + sourceReferences), `generateDiagramPreviewSchema`.
- **API** (`canvas-ai.service.ts` + `canvas-ai-mapper.ts`): `POST /projects/:id/canvases/generate-preview` builds project context via `ContextService`, calls `AiGatewayService.generateStructured` (system contract: editable structure only, no invented metrics/quotes, assumptions for gaps), assembles via `assembleGeneratedDiagram` (server ids, default ports, shared `layoutDiagram` — RADIAL for mind maps), asserts validity + 256 KB cap, returns preview with context sources merged into `sourceReferences`. Nothing persists; Create sends the preview document through the existing `POST /projects/:id/canvases` path, so generation can never bypass schema validation (3.6.7 template precedent). Member role required; audit `canvas.ai_generate_preview`.
- **Web** (`canvas-ai-generate-dialog.tsx`): prompt + type + title, preview with counts/assumptions/warnings, Create opens the new tab. Entry points: Explorer "Generate with AI" (aria-labelled, distinct from the pre-existing document-generate button) and the studio toolbar.

## 3. Tests and gate

- **Unit:** shared contract tests in `ai-contracts.test.ts`; API tests in `canvas-ai.service.test.ts` (mocked gateway): assembly produces 3 laid-out nodes/2 edges with assumptions and context sources; invalid model output → 400; viewer blocked before any AI call (gateway call count unchanged).
- **E2E** (`tests/e2e/canvas-ai.spec.ts`, test-provider marker `CANVAS_GENERATE_JSON_REQUEST` in ai-core): Explorer prompt "user flow for booking a doctor appointment" → preview shows assumptions → Create → structured editor with 6 editable nodes.

Gate (blueprint §12): valid diagram with editable nodes/connections and unsupported assumptions identified — proven above.

## 4. Honest deferrals

No streaming progress, no async generation jobs, no provider/model picker forced on the user (fields exist in the contract, unset by default). Test-provider branches live in the pre-existing ~1500-line `packages/ai-core/src/index.ts` (legacy file, same marker pattern as document generation; extraction deferred like `project-explorer.tsx`).
