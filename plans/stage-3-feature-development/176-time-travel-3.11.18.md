# 176 — Wave F: Decision Versioning & Product Time Travel (3.11.18)

Status: COMPLETE 2026-12-24. Blueprint §22 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.18 (Wave F).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `find_symbol` on
  revision writers (empty — prisma property access; writers already
  known from A2 reads: `decisions.service.ts` create/update +
  `decisions-lifecycle.service.ts`), `get_diagnostics_for_file` on
  the new service → clean `{}`.
- sequential-thinking: 3-thought design pass settled reconstruction
  semantics before implementation.
- Headroom (`project-0-framelyt-headroom`, live): stats show
  63→63 tokens, 0 saved (JSON/snapshot class = `router:noop` per
  Wave 0/E smokes). NO-GO stands; bounded slices used instead.

## §1 Verdict

Historical views reproduce recorded states exactly and name every
gap. Nothing is synthesized: reconstruction reads `DecisionRevision`
snapshots only, `resolveVersion` falls back to the nearest earlier
record with explicit `gaps[]`, and restore drafts a change proposal
instead of rewriting canonical state.

## §2 Design

- **Shared** (`packages/shared/src/decisions/timetravel.ts`):
  `decisionTimelineEntrySchema`, `decisionReconstructionSchema`,
  `timeTravelDiffSchema` (= Wave A `changeDetectionResultSchema`),
  `restoreDecisionInputSchema`, pure `resolveVersion(available,
requested)` → `{resolvedVersion, exact, gaps}`.
- **Service** (`apps/api/src/decisions/decisions-timetravel.service.ts`):
  - `timeline(projectId)` — decisions + recorded versions/timestamps.
  - `reconstruct(decisionId, version?)` — effective snapshot (payload
    lifted, `version` dropped — same unwrap as detection) of the
    resolved record; 404 when no revisions exist.
  - `diff(decisionId, from?, to?)` — defaults to the last two records;
    reuses `detectChange` (Wave A).
  - `restore(projectId, {decisionId, version})` — member-only; creates
    a **DRAFT** change request with a `CREATE_DECISION` operation
    carrying the historical title/question/choice plus a
    `REVIEW_FLAG` trace op. Canonical decision untouched.
- **Routes**: `GET /projects/:id/time-travel`,
  `GET /decisions/:id/time-travel?version=`,
  `GET /decisions/:id/time-travel/diff?from=&to=`,
  `POST /projects/:id/time-travel/restore`.
- **Web**: `decisions-timetravel-panel.tsx` (decision + version
  selectors, gaps listed verbatim, diff materiality/fields, restore
  button → CR key message) mounted in the workspace; client fns in
  `lib/api/decisions.ts`.

## §3 Tests / gates

| Gate                                                                                                      | Result                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (`resolveVersion`: exact, mid-series gap enumeration, beyond-latest, before-earliest, empty) | 94/94 pass (+4)                                                                                                                                     |
| API build, web build                                                                                      | pass (fixed `.field` vs `.path`; `json()` helper signature misuse)                                                                                  |
| Typecheck (turbo)                                                                                         | 21/21                                                                                                                                               |
| E2E `decision-timetravel.spec.ts`                                                                         | pass — v1 exact title, v99 gap text, v1→latest diff w/ title field, restore CR DRAFT + canonical unchanged, viewer 403, outsider 404s, UI panel gap |
| Serena diagnostics (new service)                                                                          | clean                                                                                                                                               |

## §4 Deferrals

- Cross-entity time travel (requirements/roadmaps/tasks views) —
  Wave J cross-studio references; revision sources there are
  payload-history only and need their own recorders.
- Mid-series gap E2E seeding needs a revision-delete affordance —
  intentionally absent; covered by pure-helper unit fixtures.
- Approval/application of restore proposals uses the Wave E engine
  unchanged (CREATE_DECISION executor already ships).
