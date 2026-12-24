# 177 — Wave G: Conflict, Drift & Staleness Intelligence (3.11.19)

Status: COMPLETE 2026-12-24. Blueprint §23 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.19 (Wave G).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): targeted `rg` used only
  to locate schema facts Serena had no index entry for (relationship
  RULES matrix, roadmap links route); `get_diagnostics_for_file` on
  the new service → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): JSON/finding-set
  class remains `router:noop` per Wave 0/E smokes (63→63, 0 saved).
  NO-GO stands; bounded slices used instead.

## §1 Verdict

Known stale references are detected without automatically rewriting
approved artifacts (blueprint acceptance gate). Four deterministic
detectors run over the recorded project graph; findings persist in
a review queue with sticky resolution.

## §2 Design

- **Shared** (`packages/shared/src/decisions/drift.ts`): pure
  `detectDrift({decisions, requirements, roadmapItems, tasks,
edges})` → drafts for:
  1. `CONTRADICTORY_APPROVALS` — EXCLUDES edge between two APPROVED decisions.
  2. `ACTIVE_TASK_ON_SUPERSEDED` — non-archived TASK linked to a SUPERSEDED decision.
  3. `EXCLUDED_ITEM_IN_ROADMAP` — roadmap item linked (IMPLEMENTS) to an OUT_OF_SCOPE requirement.
  4. `STALE_REFERENCE` — REQUIREMENT linked to a SUPERSEDED/REJECTED decision.
- **Persistence**: migration `20261224130000_stage31119_drift_findings`
  (`drift_findings`, unique `(projectId, signature)` — rescans never
  duplicate and never resurrect RESOLVED rows).
- **Service** (`decisions-drift.service.ts`): graph assembly from
  ProductEntity payloads (lifecycle/scope/planningStatus) + status
  column + Relationship rows; `scan` / `list` / `get` /
  `acknowledge` / `resolve`. Detection is read-only w.r.t. artifacts.
- **Routes**: `POST /projects/:id/drift/scan`,
  `GET /projects/:id/drift-findings?status=`, `GET /drift-findings/:id`,
  `POST /drift-findings/:id/{acknowledge,resolve}`.
- **Web**: `decisions-drift-panel.tsx` (scan button, kind-labelled
  finding cards, acknowledge/resolve) + client fns.

## §3 Tests / gates

| Gate                                                                                          | Result                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (`detectDrift`: all four kinds, archived-task skip, healthy graph empty, dedupe) | 97/97 pass (+3); drift.ts 100% lines                                                                                                                                                                                                |
| API build, web build                                                                          | pass                                                                                                                                                                                                                                |
| Typecheck (turbo)                                                                             | 21/21                                                                                                                                                                                                                               |
| E2E `decision-drift.spec.ts`                                                                  | pass — contradiction seeded via two approved decisions, supersede + task/requirement/roadmap seeds, all four kinds detected, artifact untouched assertion, sticky resolve across rescan, viewer resolve 403, outsider 404, UI panel |
| Serena diagnostics (new service)                                                              | clean                                                                                                                                                                                                                               |

Fixture notes: generic relationship RULES reject ROADMAP_ITEM as a
source, so the E2E seeds the item→requirement IMPLEMENTS link via
the canonical `POST /roadmap-items/:id/links` endpoint; SUPPORTS is
decision-sourced, so the task link uses RELATES_TO.

## §4 Deferrals

- AI semantic staleness (blueprint "AI-assisted semantic analysis")
  — v1 is deterministic-only; semantic passes can attach as a fifth
  kind behind the same queue once precision is measured (Wave L §29).
- `Diagram references an outdated workflow` / baseline-age checks
  need canvas/baseline version facts the drift input doesn't carry
  yet — extend `DriftInput` when those studios record versions.
- Auto-suggested fixes (one-click resolve-by-edit) intentionally
  absent: queue-only per acceptance gate.
