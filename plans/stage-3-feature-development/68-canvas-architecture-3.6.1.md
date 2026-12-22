# Stage 3.6.1 — Canvas Architecture (Implementation Plan)

Status: Implemented against §5 of `docs/plans/stage_3.6.md` (subphase 3.6.1), lean-complete per locked decision (custom SVG renderer behind adapters; no tldraw/React Flow). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the renderer decision made explicit: the blueprint recommends tldraw + React Flow behind one Canvas Studio interface, but tldraw's SDK requires a commercial production license. Per the locked user decision, 3.6.1 defines the adapter contracts now and ships custom SVG adapters (3.6.3/3.6.4); tldraw/React Flow adapters can be registered later under reserved renderer names without touching stored documents.

## 2. Design

- **Split-first contracts:** `packages/shared/src/canvas/` — `types.ts` (canvas types FREEFORM…CUSTOM, renderer types, background, `CanvasRendererAdapterContract` + the two SVG adapter declarations, `defaultRendererForCanvasType`), `element.ts` (discriminated element union: sticky/text/shape/draw/image/frame/product-card/node, each with its own validated content schema; product-card snapshots; node ports), `connection.ts` (`CanvasConnection` + `CanvasDocument{schemaVersion:1, elements, connections, background}`), `validate.ts` (pure cross-reference validation: duplicate ids, missing targets/ports/groups, self-connections), `operations.ts` (visual operation batch contracts carrying `baseRevision` for 3.6.9 AI), `service.ts` (DTOs + create/update/save/duplicate requests with `expectedRevision`), `template.ts` (template summaries + instantiate request for 3.6.7). Barrel `packages/shared/src/canvas.ts` re-exported from `index.ts` — public surface additive only.
- **Extend, don't duplicate:** canvas persistence rides the existing `Artifact` (`type=CANVAS|DIAGRAM`, already in the enum) + immutable `ArtifactRevision` store from Stage 2/3.4; the Editor Registry extension contract ("new EditorKind + registry entry + renderTab branch") is the integration seam for 3.6.5.
- **Audit correction to the blueprint:** §5.3's service sketch (`CanvasService.getVersions/restore/export`) maps onto existing artifact revision endpoints; export lands in 3.6.18, restore UI in 3.6.15 — contracts here already carry the shapes they need.

## 3. Tests and gate

`packages/shared/src/canvas/contracts.test.ts` (9 tests): structured doc parses + validates; freeform doc (sticky/shape/draw/product-card) parses; duplicate ids/missing target/self-loop/bad port all flagged; missing/non-frame groups flagged; unknown element type rejected by the union; renderer routing per canvas type; create/save request defaults + missing `expectedRevision` rejected; operation batch shape; template instantiate shape. Shared suite: **27 tests pass**; shared build green.

Gate: both renderer kinds are describable by one document schema, and invalid graphs are rejected by the same pure validator the API (3.6.2), web store (3.6.3), and templates (3.6.7) will share.

## 4. Honest deferrals

No renderer exists yet (adapters are contracts/declarations only — implementations are 3.6.3/3.6.4). Operation _application_ semantics land with the AI editor (3.6.9); 3.6.1 locks the wire shape. `CanvasComment`/`CanvasProposal` entities are blueprint §6 vocabulary deferred to 3.6.16/3.6.9 — no placeholder tables created.
