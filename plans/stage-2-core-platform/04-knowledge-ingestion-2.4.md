# Subphase 2.4: Knowledge Ingestion and Retrieval

User text received Dec 14, 2026. Goal: ingest product information and retrieve relevant context with correct source references.

## Scope as sent

- Pipeline: input, validation, text extraction, normalization, chunking, indexing, retrieval.
- Inputs now: plain text, Markdown, workspace artifacts, structured product entities. PDF/DOCX/web/transcripts later.
- Chunking: deterministic IDs, source offsets, document version refs, configurable sizes, content hashes.
- Indexes: Postgres full-text search, metadata filtering, optional pgvector. Start with full-text. Add semantic when an embedding provider is set.
- Retrieval: keyword, semantic, hybrid, source-aware, access control, version-aware.
- Tests: ingestion, re-ingestion, duplicates, attribution, relevance, isolation, deleted-content exclusion.

## Build decisions (this repo)

- SQLite stays. No FTS5 table and no pgvector here. Search is a simple in-process keyword score over the chunk rows of one project. The engine sits behind a store interface. Postgres full-text and semantic search can replace the scorer later without API change.
- `knowledge_chunks` table: project, source kind, source id, source version, chunk index, start/end offsets, content hash, text.
- Source kinds: TEXT, ARTIFACT, ENTITY. TEXT takes caller text + title. ARTIFACT reads the current artifact revision (2.3). ENTITY reads one Product Brain entity (2.2) and flattens its title + payload.
- Chunking: normalize whitespace, split into fixed-size windows with overlap. Defaults: 800 chars, 100 overlap. Request may set chunkSize 200..4000 and overlap 0..500.
- Chunk ID is deterministic: first 24 hex of sha256(projectId|sourceKind|sourceId|sourceVersion|index|contentHash).
- Re-ingest: delete old chunks of the same source+version, then insert. Same content hash set returns duplicatesSkipped and does not rewrite rows.
- Deleted/archived sources are excluded: archived entity/artifact returns 400 on ingest, and search skips chunks whose source is now archived or missing. Old versions excluded by default; `?version=` for an exact version.
- Search: POST /projects/:id/search {query, limit?}. Returns score-ordered chunks with source kind/id/version, title, offsets, hash. Mode keyword now. Semantic/hybrid return 400 until an embedding provider exists. No fake semantic results.
- Access: project access (2.1). Ingest needs member+. Search needs any member (viewer reads). Archived project: ingest 409, search still works for members.
- Audit rows for ingest.

## Acceptance gate

A user can ingest project notes, search for a specific requirement, and retrieve the relevant passage with a correct source reference.
