# Stage 3.5.6 — Source Acquisition Pipeline (Implementation Plan)

Status: Implemented against §"Subphase 3.5.6" of `docs/plans/stage_3.5.md`
(subphase 3.5.6). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The guard work already exists in the 3.2.8 `WebResearchService`
(HTTPS-only, private-host/DNS blocks, hop-by-hop redirect checks, domain
allowlist, timeouts, injection flags). 3.5.6 adds the missing pipeline
around it: robots.txt access policy, download-size cap on the wire,
page metadata extraction, text normalization, SHA-256 hashing, session
dedupe, source versions, snapshot/retention policy, and indexing through
`KnowledgeService.ingest`. Failed fetches persist metadata and status only
(no content, no hash of content, not indexed), so no fabricated source
content ever exists.

## 2. Requirements

Pipeline: discover -> validate URL/access policy -> fetch -> record
retrieval metadata -> extract readable text -> normalize -> hash ->
deduplicate -> store snapshot or permitted excerpt -> index.
Metadata: original URL, canonical URL, title, publisher, author (optional),
publication date (optional), retrieval timestamp, content type, content
hash, extraction status, source version. Safeguards: access restrictions,
no paywall/auth bypass, redirect validation, private/metadata destination
blocks, download size limit, sanitized content, retention/licensing policy.

## 3. Implemented (Dec 18, 2026)

- **Migration** `20261218160000_stage356_research_sources_evidence`:
  `research_sources` gains `originalUrl`, `canonicalUrl`, `contentType`,
  `extractionStatus` (MANUAL | EXTRACTED | TRUNCATED | FAILED | BLOCKED),
  `sourceVersion`, `snapshot`, `knowledgeChunkCount`, `injectionFlagsJson`.
- **Shared contracts** (`packages/shared/src/research.ts`): source DTO and
  extraction status enum; acquire/discover request schemas;
  discovered-source DTO. Old plans/sources still parse via defaults.
- **Guarded fetch hardening** (`apps/api/src/agent/web-research.service.ts`):
  - Blocks cloud metadata names and internal suffixes
    (`metadata.google.internal`, `*.internal`, `*.metadata`, `instance-data`)
    and CGNAT `100.64.0.0/10`; 169.254.169.254 was already blocked.
  - Caps download size at 512 KB (content-length check + streamed read with
    a byte limit; clipped pages store with status TRUNCATED).
  - Parses page metadata: canonical link, `og:site_name`/application name,
    author meta, publish date meta/time element.
  - `checkRobots(url)`: robots.txt for our agent (and `*`), cached 10 min,
    longest-match Allow/Disallow, redirects validated, 401/403 robots means
    disallow-all, missing robots allows. `WEB_RESEARCH_IGNORE_ROBOTS=1` is
    an explicit operator override (not used in tests).
- **Acquisition service** (`apps/api/src/research/research-acquisition.service.ts`):
  - `POST /research/:id/sources/discover` searches through the configured
    web-search connector and marks URLs already captured in the session.
  - `POST /research/:id/sources/acquire`: validates URL + robots policy
    (400 `SOURCE_ROBOTS_DISALLOWED`, no row), fetches through the guarded
    adapter, records metadata, sanitizes/normalizes text, hashes with
    SHA-256, dedupes by content hash within the session (returns existing
    source with `deduplicated: true`), assigns `sourceVersion` per canonical
    URL (new content = next version), stores excerpt + snapshot (or excerpt
    only when `RESEARCH_SNAPSHOT_MODE=excerpt`), and indexes normalized text
    via `KnowledgeService.ingest` (chunk count stored).
  - Failed fetches (403/auth/paywall -> BLOCKED, other upstream errors ->
    FAILED) store a row with original/canonical URL, host publisher, trust,
    version, empty-content hash, no excerpt/snapshot, 0 chunks, and no
    indexing. Audit event `research.source.acquisition_failed`.
  - Manual `POST /research/:id/sources` uses the same normalization, hash,
    snapshot mode, and indexing rules (status MANUAL).
- **Web** (`research-workspace.tsx`): "Capture source from URL" form;
  source rows show extraction status, version, indexed chunks, author,
  publish date, content type, canonical URL, injection flags; "Inspect
  source" shows the stored snapshot (or states that only the excerpt was
  kept).

## 4. Verification

- Unit `apps/api/src/research/source-text.test.ts` (6 tests): URL
  canonicalization (tracking params, www, slash, port, hash), deterministic
  normalization + hashing (incl. known empty hash), excerpt/publisher,
  quote containment, claim normalization, snapshot retention mode.
- API `Subphase 3.5.6` test with a fake guarded fetch (no network): full
  metadata capture, script stripping, hash, indexing + project search hit,
  same-content dedupe via tracking URL, v2 on canonical change, robots
  disallow 400 with no fetch/no row, metadata/private/local URL blocks,
  BLOCKED/FAILED/large-page rows with null content and no search hits,
  manual capture snapshot/hash/index, excerpt retention mode, viewer 403,
  outsider 404.
- API `Subphase 3.5.5` connector test updated for new page fields.
- Typecheck, lint, builds pass.

## 5. Remaining limits

- No PDF/binary extraction (HTML, plain text, JSON only; others refused).
- No paywall-detection heuristics beyond honest HTTP 401/402/403 handling
  and robots.txt; no authenticated sites.
- Index source is `TEXT` knowledge chunks (title + hash in ResearchSource);
  per-chunk back-pointers arrive with the retrieval pipeline.
- Discovery needs a configured `WEB_SEARCH_API_URL`; without it discovery
  returns the coded not-configured error.
