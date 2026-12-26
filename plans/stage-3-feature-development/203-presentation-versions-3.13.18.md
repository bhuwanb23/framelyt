# 203 — Wave 3.13.18: Versioning, Branching & Diff

Status: COMPLETE 2026-12-26. Blueprint §22 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.18.

## MCP evidence (this wave)

- Serena (`user-serena`): overviews + targeted bodies
  (snapshotOf, bumpDeck, addSlide, getHistory) before reads;
  diagnostics clean `{}` on versions service and history panel.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed (shared PASS 63, API PASS
  445 +1 skip); detached logs `brag-output/work/w18-*.log`.

## §1 Verdict

Every deck bump now records a full-fidelity v2 snapshot
(deck payload + every slide's payload and row version), so
history is actually restorable and diffable — not just
deck-title archaeology. Legacy v1 snapshots stay readable:
restore from them replaces deck metadata only and diffs are
flagged `incomplete`. Branches are honest clones sharing a
group root; merge is selective and version-checked.

## §2 Design

- Shared `presentations/versions.ts`: `presentationSnapshotV2Schema`
  (+ slide sub-schema), tolerant `parsePresentationSnapshot`
  (v2 full, v1 deck-only), pure `diffPresentations` (deck field
  changes incl. title, added/removed slide ids, per-slide
  element add/remove/change ids + layout/notes/order flags),
  strict inputs (name/restore/branch/merge + diff query).
  `createBranch*` renamed `createPresentationBranch*` — ideation
  already owned the plain names (TS2308 caught at build).
- Additive payload/DTO fields: deck `branchGroupId/branchOfId/
branchName`; `PresentationDto` mirrors them;
  `PresentationRevisionDto` gains `label`/`branchId`.
- Migration `20261226130000_stage31318_revision_label_branch`
  (+ schema.prisma fields; client regenerated, deployed).
- `snapshotOf` upgraded in place to async v2 capture (loads
  slide rows, validates via the v2 schema); all six bump sites
  await it (service, notes, editing, generation, evidence,
  living) — `presentations.mappers.test.ts` updated to match.
- API `PresentationsVersionsService`: `nameRevision` (member,
  404 unknown version), `restorePresentation` (expectedVersion
  409 guard; v2 replaces the whole slide set — create-missing
  with snapshot ids, delete-removed, version-checked updates;
  v1 keeps the current slide set), `createBranch` (clone deck +
  slides, initial `branch-created` revision, generationKeys
  cleared), `listBranches` (group root + clones), `getDiff`
  (404 missing version, incomplete on v1), `mergeSlides`
  (snapshot slides copied in; unknown ids 400; v1 snapshot 400).
  Routes under `/presentations/:id/{history/:version,restore,
branches,diff,merge-slides}`.
- Web `history-panel.tsx`: revision list with per-version label
  inputs + Name/Restore, from/to diff selects + Compare,
  branch create/list, merge block (version + slide-id list).

## §3 Gates

| Gate                                 | Result                                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts` | PASS 63/63 (3 versions fixtures: v1/v2 snapshot read, diff engine, strict inputs)                                                                                 |
| API units (full suite)               | PASS 445/445 (+1 pre-existing skip) incl. updated snapshotOf mapper test                                                                                          |
| Typecheck (turbo)                    | 21/21 (one stray-brace repair in web client caught here)                                                                                                          |
| E2E `presentation-versions.spec.ts`  | PASS (named v2, 404 unknown, diff v2→v3 added+changed, restore 409 guard + full rollback, merge resurrect 400/ok, branch clone+group, UI panel label/diff/branch) |
| Regression                           | presentation-living/notes/quality PASS (snapshot consumers)                                                                                                       |
| Serena diagnostics (service, panel)  | Clean `{}`                                                                                                                                                        |

## §4 Deferrals

- Restore/merge are not transactional across slides (pre-checked
  where cheap; deck expectedVersion is the concurrency guard) —
  acceptable for single-writer editing; split-brain concurrent
  editing is the realtime wave's problem, which this plan
  explicitly excludes.
- Branch switcher in the studio deck list: history panel lists
  the group; one-click open rides advanced UX (3.13.22).
