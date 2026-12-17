# Document Studio Architecture (Stage 3.4)

Status: 3.4.1 architecture gate. Implementation follows in 3.4.2–3.4.4
(foundation) and later subphases per `docs/plans/stage_3.4.md`.

## Audit of existing systems (3.4.1.1)

| System                                                                                                                            | Where                                                                                                | Reuse for Document Studio                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact Engine (create/read/update/duplicate/archive/restore-status, immutable revisions, revision-aware optimistic concurrency) | `apps/api/src/artifacts/`, `Artifact`/`ArtifactRevision` in `packages/database/prisma/schema.prisma` | **Canonical content + version store.** Documents are DOCUMENT artifacts; every save appends an immutable revision; stale saves 409 via `expectedVersion`. |
| Change records + diff engine                                                                                                      | `apps/api/src/changes/`                                                                              | Revision diffs/history already recorded on every content edit.                                                                                            |
| Approvals + staged changes                                                                                                        | `apps/api/src/agent/approvals.service.ts`, staged-changes                                            | AI-proposed document edits (3.4.6+) stage through the same approval flow; nothing applies without approval.                                               |
| Editor registry                                                                                                                   | `apps/web/src/components/ide/editor/registry.ts`, `editor-area.tsx`                                  | `EditorKind` extended with `"document"` (3.4.1); registry selection per artifact type/row in 3.4.3.                                                       |
| IDE shell (tabs, explorer, palette, search, session)                                                                              | `apps/web/src/components/ide/**`, Stage 3.1 hooks                                                    | Documents open as artifact tabs; explorer/palette/search integration in 3.4.4 reuses artifact actions.                                                    |
| Agent runtime + tools (3.2.8/3.2.10)                                                                                              | `apps/api/src/agent/tools.service.ts`                                                                | Document operations in 3.4.6+ are new tools over ArtifactsService/DocumentsService, forced to DRAFT/staged like other write tools.                        |
| Product Brain + context engine                                                                                                    | `apps/api/src/product-brain/`, `apps/api/src/context/`                                               | Grounding for generation (3.4.6/3.4.9). Stage 3.3 is not built yet; foundations here do not depend on it.                                                 |
| Knowledge search                                                                                                                  | `apps/api/src/knowledge/`                                                                            | Document indexing/search reuse (3.4.4 verification).                                                                                                      |

## Boundaries (3.4.1.2)

- **Document metadata** — new `Document` row, 1:1 with `Artifact`
  (`artifactId` unique): document type (PRD, FEATURE_SPEC, …), document
  status (DRAFT/IN_REVIEW/APPROVED/PUBLISHED/ARCHIVED), timestamps.
  Implemented in 3.4.2.
- **Structured content** — ProseMirror-compatible JSON string stored in
  `ArtifactRevision.content` with `contentFormat: "JSON"`. Markdown,
  HTML, PDF, DOCX are generated representations (export is 3.4.17).
- **Embedded references** — ProseMirror nodes with attrs (`reference`,
  `embeddedArtifact` placeholders in 3.4.2 schema; real rendering in
  3.4.11). Every block node carries a stable `attrs.id` (3.4.2
  validation) so AI edits, comments, citations, and impact analysis
  can address blocks.
- **Comments** — later (3.4.16), anchored to block ids.
- **Suggestions / staged AI changes** — existing staged-change +
  approval machinery (3.4.13 surfaces doc-specific diff review).
- **Versions** — `ArtifactRevision` (immutable, restore copies forward).
- **Export jobs** — later (3.4.17); the `export` operation below is a
  contract placeholder until then.

## Service contract (3.4.1.3)

Target `DocumentService` surface, implemented in 3.4.2 by a thin
`DocumentsService` delegating to `ArtifactsService` (never duplicating
revision/authz logic). Every method takes the authenticated user id and
enforces workspace/project authorization first (outsider 404, viewer
403 on writes — same patterns as artifacts).

| Operation              | Maps to                                                                                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create(input)`        | `ArtifactsService.createArtifact` (type DOCUMENT, contentFormat JSON, default empty ProseMirror doc) + insert `Document` row                                                            |
| `get(id)`              | `ArtifactsService.getArtifact` + `Document` row → merged `DocumentDto`                                                                                                                  |
| `update(id, input)`    | Title/status via artifact header update + Document status sync; content via `ArtifactsService.updateArtifact` (expectedVersion → 409 on conflict) after ProseMirror/block-id validation |
| `getVersions(id)`      | `ArtifactsService.listVersions` (existing endpoint)                                                                                                                                     |
| `restore(id, version)` | `ArtifactsService.restoreArtifact` (existing endpoint)                                                                                                                                  |
| `export(id, format)`   | Contract only in this pass; implementation in 3.4.17                                                                                                                                    |

## Editor extension contract (3.4.1.4)

`EditorKind` in `apps/web/src/components/ide/editor/registry.ts` is now
`"generic" | "document"`. Rules:

- Artifact **type** still selects the coarse editor family through
  `EDITOR_REGISTRY`; `"document"` is selected when the artifact has a
  `Document` row (wired in 3.4.3), regardless of type-derived default.
- Future editors (canvas, roadmap, slides) add a new `EditorKind`
  member + registry entry + a `renderTab` branch in `editor-area.tsx`;
  tabs, session restore, and split view are kind-agnostic and must not
  need changes.
- Custom ProseMirror blocks (callouts, references, embedded artifacts)
  register as Tiptap extensions in the document editor; their node
  types are enumerated in the shared document schema (3.4.2) before
  server-side validation accepts them.

## Integration contracts (3.4.1.5)

Document Studio uses existing services rather than creating duplicate
artifact, AI, or approval engines:

- Content/version writes → `ArtifactsService` only.
- AI generation/editing → existing agent runtime + tools (3.4.6+).
- Human approval of AI edits → existing approvals/staged changes.
- Search → existing knowledge/artifact search.
- Jobs (export/generation) → existing worker/Jobs patterns when built
  (3.4.17+); no new queue in this pass.

## Data flow

```mermaid
flowchart LR
  editor["Tiptap DocumentEditor"] -->|"PATCH content + expectedVersion"| docsSvc["DocumentsService"]
  docsSvc -->|"validate PM JSON + block ids"| artifactsSvc["ArtifactsService"]
  artifactsSvc -->|"immutable revision"| revisions["ArtifactRevision"]
  docsSvc --> docRow["Document row (1:1)"]
  agent["Agent Runtime (3.4.6+)"] --> artifactsSvc
  explorer["Explorer / Palette / Tabs"] --> docsSvc
```

## Architecture decision records

- **ADR-3.4-1 Extend, don't duplicate.** Documents are artifacts with a
  metadata row. Revisions, restore, duplicate/archive, change records,
  approvals, search, and authz already work; a parallel document store
  would fork all of them. (`docs/plans/stage_3.4.md` §3.4.2.6 agrees.)
- **ADR-3.4-2 ProseMirror JSON is canonical.** Structured JSON (not
  HTML/Markdown) is the stored editable form so blocks stay addressable
  (`attrs.id`) for AI edits, comments, citations, and diffs. Stored in
  the existing `contentFormat: "JSON"` slot; rendered formats are
  derived.
- **ADR-3.4-3 Document status is authoritative, artifact status
  derives.** Document statuses (IN_REVIEW/APPROVED/PUBLISHED) have no
  artifact equivalent; mapping DRAFT→DRAFT, IN_REVIEW/APPROVED/
  PUBLISHED→ACTIVE, ARCHIVED→ARCHIVED keeps explorer/AI behavior
  unchanged without widening the artifact enum.
- **ADR-3.4-4 Tiptap on ProseMirror.** Tiptap provides the React glue,
  commands, and extension ecosystem; raw ProseMirror would cost more
  integration time for the same schema. Confirmed by user decision
  before 3.4.3.
- **ADR-3.4-5 Keep SQLite/Prisma and the modular monolith.** The source
  plan mentions PostgreSQL/BullMQ/Yjs; none are prerequisites for
  3.4.1–3.4.4. Revisit only when a subphase actually needs them
  (collaboration 3.4.16+, export jobs 3.4.17).

## Known bounds

- Content cap is the existing 256 KB per revision
  (`artifactContentSchema`); very large ProseMirror docs may hit it —
  revisit with object storage later, as already noted in Stage 2.
- Stage 3.3 is not built; Product Brain grounding lands at 3.4.9.
