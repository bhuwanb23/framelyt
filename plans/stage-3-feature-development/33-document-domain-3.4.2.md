# Stage 3.4.2 — Document Domain & Data Model (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.4.md` (subphase
3.4.2). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with the locked storage decision applied: metadata 1:1 with
Artifact (ADR-3.4-1), content/revisions in the Artifact Engine. The
plan's document status enum (DRAFT/IN_REVIEW/APPROVED/PUBLISHED/
ARCHIVED) does not match the artifact enum, resolved by ADR-3.4-3
(document status authoritative, artifact status derived) rather than
widening artifact statuses and disturbing explorer/agent behavior.

## 2. Requirements

Document metadata (id, workspace/project/artifact ids, title, type,
status, revision, creator/last editor, timestamps); 13 document types
(PRD … CUSTOM); 5 document statuses; ProseMirror-JSON content schema
(paragraphs, headings, lists, tables, images, code blocks, callouts,
references, embedded artifacts); stable block identifiers; extend the
Artifact Engine. Gate: documents created, persisted, retrieved,
associated with correct workspace/project.

## 3. Implemented

- Shared (`packages/shared/src/documents.ts`, barrel-exported):
  `documentTypeSchema` (13 types), `documentStatusSchema` (5),
  `artifactStatusForDocument` derivation, summary/full DTOs,
  create/update/duplicate schemas, and ProseMirror helpers —
  `parseProseMirrorDoc`, `collectBlockIds`, `validateBlockIds`
  (unique non-empty `attrs.id` on block nodes),
  `assignBlockIds`, `emptyProseMirrorDocString`.
- DB: `Document` model (`artifactId @unique` → Artifact cascade,
  documentType, status) + migration
  `20261217130000_stage342_documents`; deployed to dev + test DBs.
- API (`apps/api/src/documents/`): `DocumentsService` delegating to
  `ArtifactsService` — `POST /projects/:id/documents` (DOCUMENT
  artifact, contentFormat JSON, default empty PM doc, + metadata row),
  `GET /documents/:id` (merged DTO with content; 404 for non-documents
  and outsiders), `GET /projects/:id/documents` (summaries),
  `PATCH /documents/:id` (PM/block-id validation → 400; revision-aware
  save via expectedVersion → 409 stale; status syncs derived artifact
  status), `POST /documents/:id/duplicate` (copies metadata as DRAFT).
  Viewer writes 403 via the artifact engine's member+ rules.
- Tests: API "Subphase 3.4.2" — create/get/list, default empty doc,
  content save → revision 2, stale 409, duplicate/missing block ids
  400 with state unchanged, IN_REVIEW → artifact ACTIVE sync,
  duplicate metadata copy, plain artifact 404, viewer read/write and
  outsider isolation.

## 4. Remaining limits

256 KB content cap inherited from artifacts; block-id assignment on
the client arrives with the editor (3.4.3) — server validates only.
Title lives on the artifact row (single source); Document DTO mirrors
it at read time.
