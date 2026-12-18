# Stage 3.4.19 — Security, Performance & Reliability, targeted (Implementation Plan)

Status: Implemented against §23 + §25 of `docs/plans/stage_3.4.md`
(subphase 3.4.19), targeted depth per locked decision. Tracker:
`docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The security batch ran first and exposed **no code failures**:
authz held across the entire `/documents/:id/*` surface including the
new 3.4.17/3.4.18 routes. The only surprise was confirmational — an
oversized import payload is rejected by the body parser with **413**
before schema validation ever sees it, which is the desired behavior
(plan allows 413/400). No speculative hardening rewrites were made.

## 2. Security batch (API `Subphase 3.4.19`)

One user (owner) + member + viewer + outsider; document, comment and
quality report seeded by the owner. Assertions:

- **Outsider → 404 on all 23 routes**: GET/PATCH document, duplicate,
  branch create/list/compare, references, citations, impact, embeds,
  comments GET/POST, comment resolve (real comment id), quality
  report POST/GET, quality resolve (real report id), export,
  generate-section, suggest-edit, review-history, version label,
  project generate, project import. No existence leak anywhere.
- **Anonymous → 401** (auth guard).
- **Viewer**: reads 200 (document, comments, branches, references);
  writes 403 (PATCH, duplicate, branch, export, comment, quality
  report, generate-section, import).
- **Malicious HTML import** (script, `onerror`, `javascript:` href,
  `onclick`, iframe to evil.example, `<style>` body): stored content
  keeps only "Safe paragraph."; none of `alert(1..4)`, `onerror`,
  `onclick`, `javascript:`, `evil.example`, `STYLEMARKER` present.
  Sanitization is by construction (extract-only parser from 3.4.17).
- **Oversized/malformed**: 1,500,001-char markdown import → 413
  (body-parser limit, before Zod); invalid base64 DOCX → 400;
  import format `exe` → 400; export format `zip` → 400. Never 500.
- **Agent `document.export`**: owner AGENT run COMPLETED; outsider
  run denied at the run gate or failed (never COMPLETED); viewer run
  FAILED the tool permission check. The tool cannot bypass project
  access.

## 3. Reliability

- **Autosave bounded retry** (`saveNow` in `document-editor.tsx`):
  transient (non-409) failures retry up to 2 extra times with
  backoff (500ms, 2s quadratic); 409 conflicts are never retried and
  still surface the conflict banner with local text kept. Content is
  snapshotted once per save chain; the existing dirty-check
  reschedules if the user typed during retries.
- **Export failures** already coded server-side
  (`DOCUMENT_EXPORT_FAILED` BadRequest, 3.4.17); UI surfaces
  `transferError`. No partial downloads (bytes generated fully
  before streaming).
- **Revision integrity** via expectedVersion/409 unchanged; covered
  by the existing suite.

## 4. Performance smoke (honest, this machine)

Warm API (built dist, SQLite `test.db`, loopback fetch, one run of a
temporary probe script, deleted afterwards). Document ≈ 10,000 words
(125 paragraphs × 80 words + heading + 3-item list; 40,627 chars):

| Operation                                 | Samples (ms) | Median |
| ----------------------------------------- | ------------ | ------ |
| Create document (≈10k words)              | 69           | 69     |
| GET document                              | 14, 16, 20   | 16     |
| GET revisions (`/artifacts/:id/versions`) | 16, 16, 17   | 16     |
| PATCH autosave (full content)             | 70           | 70     |

**Not measured** (recorded honestly, per plan): 50,000-word documents,
10-page DOCX/PDF render timings, browser-side editor interaction
timing on large docs, any production/p95 claim. These are dev-machine
smoke numbers over loopback SQLite — directional only.

## 5. Verification

- API `Subphase 3.4.19` test green (suite now 56 tests).
- Autosave retry is web-only; covered by the full E2E regression at
  close-out (no dedicated retry-injection E2E — failure injection
  would need new test infra, out of scope for this cut).
