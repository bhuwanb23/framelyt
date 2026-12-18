# Stage 3.6.2 — Canvas Domain & Data Model (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.6.md` (subphase 3.6.2), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with the extend-don't-duplicate rule applied: the blueprint's entity list (Canvas, CanvasRevision, CanvasElement, CanvasConnection, CanvasGroup, CanvasReference, CanvasComment, CanvasProposal) collapses onto what already exists — elements/connections/groups/references are fields of the versioned `CanvasDocument` JSON (3.6.1 schemas), revisions are the Artifact Engine's immutable `ArtifactRevision` rows, and only the 1:1 `Canvas` metadata row is new (exact precedent: Stage 3.4.2 `Document`). Comments/proposals stay contract-only until 3.6.16/3.6.9.

## 2. Design

- **Prisma:** `Canvas` model (`artifactId` unique FK → `Artifact`, `canvasType`, `rendererType`, timestamps) + migration `20261218220000_stage362_canvases`; back-relation `Artifact.canvas`.
- **Service** (`apps/api/src/canvas/canvas.service.ts`): create (artifact + revision 1 + canvas row in one transaction; freeform/custom → artifact type `CANVAS`, structured types → `DIAGRAM`; renderer defaults via `defaultRendererForCanvasType`), get/list (summaries without document), update (title/status/type/renderer), `saveRevision` (server-side `validateCanvasDocument` + 256 KB guard + `expectedRevision` optimistic check → `ConflictException` 409, mirroring the Artifact Engine), list/get revision (data endpoints; history UI is 3.6.15), duplicate (copy artifact + latest content). Audit events `canvas.created/updated/saved/duplicated`. Authz: outsider 404, viewer 403 on writes, archived project/artifact write-blocked — identical pattern to research monitoring.
- **Routes** (`canvas.controller.ts`, behind `AuthGuard` — the 3.5.20 lesson applied): `POST/GET /projects/:id/canvases`, `GET/PATCH /canvases/:id`, `PUT /canvases/:id/revisions`, `GET /canvases/:id/revisions[/:version]`, `POST /canvases/:id/duplicate`. Zod pipes on bodies, `ParseIntPipe` on version.
- **Web client:** `apps/web/src/lib/api/canvas.ts` — typed wrappers for all eight operations.

## 3. Tests and gate

`apps/api/src/canvas/canvas.service.test.ts` (6 tests, stateful mocked-prisma pattern): freeform create → `CANVAS` artifact + revision 1; structured create → `DIAGRAM` + structured renderer; save revision 2 then stale `expectedRevision` → 409; reload byte-identical; revision 1 empty-document read + summaries; dangling-connection save → 400 with nothing persisted; duplicate copies document at fresh revision 1; outsider create blocked and viewer save blocked with zero extra artifacts/revisions. API + web typecheck green; ESLint clean; `canvas.service.ts` at 394 lines (within the ~400 rule, flagged for extraction if it grows in 3.6.7 template instantiation).

Gate (blueprint §6): both kinds save, restore (read any revision), and version — proven above.

## 4. Honest deferrals

No `CanvasComment`/`CanvasProposal` tables (3.6.16/3.6.9). Revision _restore_ writes (copy-forward) and history UI land in 3.6.15; the read endpoints exist now so 3.6.3's studio never needs a schema change to show them. The 256 KB `ArtifactRevision.content` cap bounds a single revision; exceeding it is an explicit 400 today and an object-storage follow-up later — never silent truncation.
