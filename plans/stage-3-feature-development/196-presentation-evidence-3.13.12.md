# 196 — Wave 3.13.12: Product Brain & Evidence Integration

Status: COMPLETE 2026-12-26. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.12.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on
  presentations-evidence.service.ts, presentations.controller.ts,
  evidence-panel.tsx.
- Headroom: not needed (small structured payloads; bounded
  detached-log slices for raw logs).
- RTK: `rtk vitest run` collapsed unit output (shared PASS 45,
  API PASS 18); detached logs under `brag-output/work/req313-w12*.log`.

## §1 Verdict

Slides now carry managed, grounded evidence. Any slide reference
can be attached through a version-checked API that stamps the
source entity's live version and rejects fabricated ids and type
mismatches; reads resolve titles and freshness, so the studio
shows a stale badge the moment a cited requirement/decision/
roadmap moves. The deck-level source index aggregates every
citation across slides.

## §2 Design

- Shared `presentations/evidence.ts`: strict
  `slideReferenceDtoSchema` (reference + live title/currentVersion
  - stale), `slideReferencesResponseSchema`,
    `deckSourceIndexEntrySchema`/`deckSourceIndexResponseSchema`,
    strict version-checked add/remove inputs, and the pure
    `isSlideReferenceStale(captured, current)` rule (stale only when
    a live version exists and differs).
- API `PresentationsEvidenceService` (module wired beside the
  visuals service):
  - `GET …/slides/:slideId/references` — viewer-level; resolves
    titles/versions against same-project entities (unresolvable →
    nulls, stale=false).
  - `POST …/slides/:slideId/references` — member; grounds the
    entity (same project, optional type must match, else 400),
    stamps `capturedVersion` at the live version, re-stamps on
    re-attach; slide version-checked write + one deck bump
    (revision `reference-added`, audit `presentation.updated`).
  - `DELETE …/slides/:slideId/references` — member; detaches
    (unknown ref → 400), same write/bump discipline
    (`reference-removed`).
  - `GET /presentations/:id/references` — deck source index:
    unique entities with citing slide ids and any-slide stale flag.
- Web `evidence-panel.tsx` (inspector, below SLIDE ELEMENTS):
  resolved reference list (title, type, captured/current versions,
  `evidence-stale-badge` when stale), Remove per row, attach form
  (entity id + optional type, server errors inline), and a DECK
  SOURCES index. Refetches on slide/version change; mutations
  trigger the workspace's normal deck reload.

## §3 Gates

| Gate                                                                 | Result                                                                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`                                 | PASS 45/45 (3 evidence fixtures: DTO resolution incl. unresolvable, freshness rule matrix, strict version-checked inputs)                                         |
| API units (`src/presentations`)                                      | PASS 18/18                                                                                                                                                        |
| Shared + API + web builds                                            | PASS                                                                                                                                                              |
| Typecheck (turbo)                                                    | 21/21                                                                                                                                                             |
| E2E `presentation-evidence.spec.ts`                                  | PASS (empty → fabricated 400 → type-mismatch 400 → grounded attach stamps v1 → deck index → requirement PATCH v2 → stale=true API + badge UI → UI detach empties) |
| E2E `presentation-generate.spec.ts` + `presentation-visuals.spec.ts` | PASS (regression)                                                                                                                                                 |
| Serena diagnostics (service, controller, panel)                      | Clean `{}`                                                                                                                                                        |

## §4 Deferrals

- Living-presentation stale detection + auto-rewrite: 3.13.17
  (this wave is stamping + display only, per plan).
- Evidence-aware AI grounding in generation/edit prompts beyond
  reference anchoring: covered by Waves 8–10 validators; deeper
  claim-level citation checking deferred to quality intelligence
  (3.13.16).
- Attach-by-search picker (today: paste id + optional type):
  advanced UX 3.13.22.
