# Stage 3.4.1 — Document Studio Architecture (Implementation Plan)

Status: Implemented against §2 of `docs/plans/stage_3.4.md` (subphase
3.4.1). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Every named existing system (Artifact Engine, versioning, 3.1
editor registry, 3.2 agent runtime, approvals) exists as described and
is reusable; the "extend, don't duplicate" instruction (§3.4.1.5 in the
source plan) is the right call and is adopted as ADR-3.4-1. Two plan
assumptions corrected against reality: the DB is SQLite via Prisma (not
PostgreSQL), and Stage 3.3 is not built yet — foundations here do not
depend on it (Product Brain grounding is 3.4.9).

## 2. Requirements

Audit existing components (Artifact Engine, versioning, editor
registry, agent runtime, Product Brain, approvals); define document
boundaries (metadata, structured content, embedded references,
comments, suggestions, versions, export jobs); define document
services with authorization context; define editor extension contracts;
define integration contracts (existing services only, no duplicate
engines). Deliverables: architecture, service interfaces, editor
extension architecture, data-flow spec, ADRs. Gate: architecture
supports persistent content, revisions, AI operations, and future
extensions without duplicating Stage 2 infrastructure.

## 3. Implemented

- `docs/03-architecture/document-studio-architecture.md`: audit table
  mapping each existing system to its Document Studio reuse; boundary
  definitions; `DocumentService` contract table mapped onto existing
  `ArtifactsService` methods (create/get/update explicit; versions/
  restore reuse existing endpoints; export is contract-only until
  3.4.17); editor extension contract; integration contracts; data-flow
  diagram; ADRs 3.4-1..5 (extend-don't-duplicate, ProseMirror JSON
  canonical, document-status authoritative with derived artifact
  status, Tiptap on ProseMirror, keep SQLite/monolith); known bounds.
- `apps/web/src/components/ide/editor/registry.ts`: `EditorKind`
  extended to `"generic" | "document"` with the extension contract
  documented. No behavior change in this subphase (all types still
  resolve to `"generic"`; document selection wired in 3.4.3).

User-locked decisions before planning: Tiptap + ProseMirror stack;
extend Artifact with a 1:1 Document metadata model.

## 4. Remaining limits

Architecture only — no Document table, API, or editor yet (3.4.2–3.4.4).
256 KB content cap and missing 3.3 noted in the architecture doc.
