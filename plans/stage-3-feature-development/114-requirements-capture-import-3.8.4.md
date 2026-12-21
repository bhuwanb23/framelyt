# Stage 3.8.4 — Requirements Capture & Import (Implementation Plan)

Status: Implemented against §8 of `docs/plans/stage_3.8.md` (subphase 3.8.4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The ingestion workflow (select source → extract → classify → dedupe → review queue → confirm) maps directly onto the inherited preview → approve → apply pattern; the only new machinery is source-text loading, kept in one small module (`requirements-sources.ts`) with leak-safe project validation per source kind.

## 2. Design

- **Sources:** raw notes (textarea), PRD document (artifact id → ProseMirror text harvest), canvas diagram (artifact id → latest revision text), approved concept (id → concept fields), research session (id → question + findings). All loaders 404 on cross-project ids and cap text at 12k chars.
- **AI extract** (`POST /projects/:id/requirements/extract-preview`): candidates carry `origin` (EXPLICIT/INFERRED/SUGGESTED), `reqType`, `priority`, `rationale`, `sourceExcerpt`, `openQuestions`; unresolved items also surface as top-level `questions`. Shape block + ≤3 repair rounds + marker-last (fake marker `REQUIREMENT_EXTRACT_JSON_REQUEST`).
- **Dedupe before apply:** the server annotates each candidate with `duplicateOfKey` when its normalized title matches an existing requirement — the UI disables those checkboxes. Apply (`POST /projects/:id/requirements/bulk`) re-checks titles and reports `skippedTitles`; excerpts stamp `SourceReference` rows (UNVERIFIED) on create.
- **UI:** capture panel in the workbench (source kind/id or notes, Extract → preview with duplicate badges → Create selected).

## 3. Tests and gate

| Gate                                                                                           | Result     |
| ---------------------------------------------------------------------------------------------- | ---------- |
| MiMo probe `req-waveb-probe.mjs` (NOTES extract: 4 candidates, duplicate flagged REQ-001)      | pass (69s) |
| E2E `requirements-capture.spec.ts` (preview duplicate badge → apply → REQ-002 origin INFERRED) | pass       |

## 4. Honest deferrals

Source selection is id-based (no document/concept/session picker yet — same deferral class as 3.7 evidence attach); text harvesting is `text`-node extraction, so diagram-only canvas semantics (edges) are not read. Duplicates are title-exact only here; semantic duplicate detection is 3.8.10.
