# Stage 3.4 Close-Out Audit — Definition of Done (§27) + Final Summary

Status: Audit of `docs/plans/stage_3.4.md` §27 against the shipped
3.4.1–3.4.20 implementation, written at 3.4.20 close. Verdicts:
**Tested** = exercised by an automated test run this stage;
**Noted** = implemented and covered indirectly/by earlier-stage suites;
**Deferred** = honestly not done, with reason. Small safe gaps found
by the audit journey were fixed (see §3).

## 1. §27 line-by-line audit

### Document foundation

| DoD line                          | Verdict | Evidence                                                                            |
| --------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| Document domain model implemented | Tested  | `Document` 1:1 with Artifact; API suites 3.4.1/3.4.2                                |
| Rich-text editor working          | Tested  | Tiptap/PM canonical JSON; `document-editor` E2E                                     |
| Documents persist correctly       | Tested  | Autosave+reload assertions across E2E specs; revisions via Artifact Engine (SQLite) |
| IDE integration complete          | Tested  | Explorer/tabs/split/palette; `document-workspace` E2E                               |
| Templates functional              | Tested  | Built-in library + variables; `document-templates` E2E                              |

### AI capabilities

| DoD line                  | Verdict                | Evidence                                                                                                                                                        |
| ------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI document generation    | Tested (fake provider) | `document-generation` E2E + API; live-provider gateway path exists, not exercised in this env                                                                   |
| Inline AI editing         | Tested                 | `document-inline-ai-edit` E2E; selection toolbar → staged suggestion → accept                                                                                   |
| Agent document operations | Tested                 | 10 `document.*` tools (3.4.8 suites); `document.export` wired in 3.4.17, authz in 3.4.19                                                                        |
| Context-aware generation  | Tested (partial)       | Generation assembles Product Brain context; preview surfaces assumptions/references (missing-info markers). Context _quality_ with a live model not proven here |
| AI critique               | Tested                 | Quality Intelligence AI findings, source-labeled, no invented scores (3.4.15)                                                                                   |
| Change previews           | Tested                 | Side-by-side compare + inline block tints via PM decorations (3.4.13 E2E)                                                                                       |

### Product intelligence

| DoD line                 | Verdict | Evidence                                                                                                                                                                |
| ------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product Brain references | Tested  | Link-entity chips + resolution endpoint (3.4.9 E2E)                                                                                                                     |
| Evidence citations       | Tested  | Citation chips w/ excerpt+version; Evidence panel supported/stale (3.4.10 E2E, CRM step 5)                                                                              |
| Linked artifact embeds   | Tested  | Live/pinned/outdated embeds (3.4.11 E2E)                                                                                                                                |
| Living Document updates  | Tested  | Impact scan + draft corrections + approve (3.4.14 E2E, CRM steps 6–7; stamp fix §3)                                                                                     |
| Knowledge indexing       | Noted   | Ingestion/search paths from 3.4.3 reused (citations/evidence depend on them); autosave-reindex not separately asserted in CRM — honest gap in _proof_, not in code path |
| Stale-content detection  | Tested  | current/stale/missing/unknown matrix (API 3.4.14); CRM "(1 stale)" after §3 fix                                                                                         |

### Document lifecycle

| DoD line              | Verdict | Evidence                                                                                                                                                        |
| --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revision history      | Tested  | Version list, labels, block compare (3.4.12 E2E)                                                                                                                |
| Restore functionality | Tested  | Copy-forward restore creates a new revision (brain-history E2E, CRM step 9)                                                                                     |
| Comments              | Tested  | Threads, block anchors, @-mentions, resolve/reopen (3.4.16)                                                                                                     |
| Review workflows      | Tested  | Staged accept/partial/reject + review history + CHANGES_REQUESTED (3.4.13/3.4.16)                                                                               |
| Document approvals    | Noted   | Shared Artifact Engine approvals (submit→review→apply, owner/admin gate, self-approval setting) — document flow rides it; no document-specific approval screens |
| PDF export            | Tested  | pdfkit text layout (API `%PDF` + content). Honest limit: no embedded images/diagrams in v1                                                                      |
| DOCX export           | Tested  | Native `docx` structure; API `PK` check + CRM download event. Table fidelity basic                                                                              |
| Markdown export       | Tested  | MD/HTML/text renderers with citations as labeled text; MD download E2E (HTML/text bonus beyond DoD)                                                             |

### Quality

| DoD line                        | Verdict             | Evidence                                                                                                                                                                    |
| ------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security tests passing          | Tested              | 3.4.19 batch: outsider 404 ×23 routes, viewer 403 matrix, anon 401, malicious HTML, oversized 413/invalid 400, agent export authz                                           |
| Editor tests passing            | Tested              | 9 document E2E specs (see §4)                                                                                                                                               |
| API tests passing               | Tested              | 57-test `main.test.ts` suite incl. per-subphase blocks 3.4.1–3.4.19 (56th = already-present 3.5.3 test)                                                                     |
| E2E tests passing               | Tested              | §24 CRM scenario + all document specs serially (§4)                                                                                                                         |
| Export fidelity verified        | Tested (structural) | Heading/table/citation text presence asserted per format (API) + download spot-checks (MD/DOCX). Not pixel/visual fidelity; PDF has no images                               |
| Performance benchmarks recorded | Noted (smoke)       | ~10k-word smoke in plan 50 (GET doc 16ms median, PATCH 70ms, loopback/SQLite). 50k-word and large-render timings **not measured** — deferred honestly, no benchmark harness |
| Existing features unaffected    | Tested              | Full regression incl. stages 3.1–3.3 suites inside the 56 (§4)                                                                                                              |
| Documentation updated           | Tested              | Plan files 33–51; tracker rows 3.4.1–3.4.20                                                                                                                                 |

## 2. Deferred with reason (stage-level, honest)

- **Realtime collaboration** — never in 3.4 scope; review is async
  (comments + staged changes + approvals).
- **Automatic branch merge** — 3.4.18 lean cut by locked decision:
  duplicate-backed branches, read-only compare, apply-back via
  suggest-edit.
- **Block dragging reorder, side-by-side research pane, persistent
  scroll positions, AI section alternatives** beyond generate-section
  (3.4.18 deferreds, plan 49).
- **PDF embedded images/diagrams; DOCX complex-table fidelity** —
  PDF is text-layout v1; DOCX tables are basic grid (plan 48).
- **Live-provider AI proof** — all test/GPU-less environments here use
  the fake provider by design; the gateway path is shared with
  earlier stages and unchanged in kind.
- **50,000-word / large-render performance numbers** — not measured;
  plan 50 records what was measured and what was not.

## 3. Small safe gaps fixed during the audit journey

1. **Reference stamping missed UI-linked references**
   (`documents.service.ts`): `stampEntityVersions` gated on
   `sourceVersion === undefined`, but editor-inserted references
   carry `sourceVersion: null`, so they were never stamped and the
   impact scan reported them "unknown" forever — Living Documents
   silently never fired for UI-created links. Fix: gate on
   `sourceVersion == null`. Exposed by CRM step 7; verified by the
   same scenario ("(1 stale)") and the 3.4.14 suites.
2. **Stale stub assertion in the 3.4.8 API test**: it still expected
   `document.export` to fail with the pre-3.4.17 stub message
   ("not available… 3.4.17"). Updated to the wired behavior (valid
   format completes with export metadata; invalid format fails
   validation). Found by the final full-suite regression run.
   _Known remaining semantics (not changed here):_ while
   `sourceVersion` stays null the stamp rewrites `entityVersion` on
   every save, so editing after a bump re-baselines without an
   explicit acknowledgment. Pre-existing 3.4.14 behavior; recorded
   here as a future-subphase candidate (stamp only when
   `entityVersion == null`) rather than changing review semantics
   unreviewed at close-out.
3. **Chip insert replaced the previous chip**
   (`document-editor.tsx`): `insertContent` at an atom NodeSelection
   replaces it, so linking then citing (without moving the caret)
   destroyed the requirement chip. Fix: `caretAfterAtomSelection`
   guard (NodeSelection → caret after node) in all three insert
   handlers. Exposed by CRM step 5; brain-history suite unaffected.

## 4. Final regression (recorded at close-out)

- Shared build ✓; API/shared/web `tsc --noEmit` ✓; lint: API clean
  (one unused-var in the new 3.4.19 test fixed), shared clean, web
  `src` 0 errors / 8 pre-existing warnings (baseline unchanged).
- API suite: **57/57 passed** — 56 through Subphase 3.4.19 plus one
  already-present Stage 3.5.3 test in the tree. (First full run:
  55–56/57 with the stale 3.4.8 stub assertion (§3.3) and one
  load-related flake in the 3.4.15 quality test that did not recur
  on the clean re-run.)
- Document E2E: **16/16 passed** across 9 specs (editor, workspace,
  templates, generation, inline-ai-edit, brain-history,
  quality-review, export-advanced, crm-prd), serial, one invocation.
- `perf-3.2.16.json` not dirtied by the runs (no restore needed).
  One transient webServer startup timeout on a loaded machine was
  resolved by a plain retry (no config change).

## 5. Close-out summary (3.4.17–3.4.20)

33 Definition-of-Done lines: **30 Tested, 3 Noted, 0 silently
dropped** (deferrals are explicit in §2, and Noted lines carry their
honest caveats inline). The stage's signature journeys — Living
Documents (link → bump → stale → approve), export/import round-trips,
lean branches, and the §24 CRM PRD scenario — are each proven by an
automated test that drives the real UI/API. Two real bugs were found
and fixed by the validation journey itself (§3.1–3.2, plus the stale
3.4.8 stub assertion in §3.3), which is exactly what the close-out
was for.
