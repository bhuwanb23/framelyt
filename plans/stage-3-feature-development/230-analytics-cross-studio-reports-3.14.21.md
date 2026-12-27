# 230 — Product Analytics Cross-Studio Reports (3.14.21)

Status: complete (Wave 9 of the Stage 3.14.13–24 completion slice)
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.14.21

## MCP evidence

Serena `user-serena` live (stale-Prisma LSP lag noted in doc 229; direct
`tsc` is the Wave 9 gate). Headroom `user-headroom` live, 0 compressions
this wave (payloads small). RTK explicit-prefix throughout.

## §1 Verdict

Analytics findings now become connected DRAFT artifacts in Document
Studio, Presentation Studio, and Task Management — by explicit user
action only, with lineage embedded in the artifact itself. Nothing is
auto-approved, sent externally, or able to change approved decisions
(blueprint §25 acceptance gate).

## §2 Design

- Shared (`packages/shared/src/analytics.ts`): `analyticsReportKindSchema`
  (OUTCOME_REVIEW / EXPERIMENT_REVIEW / EXECUTIVE_PRESENTATION /
  INVESTIGATION_TASK / RESEARCH_DRAFT), create input (kind +
  sourceEntityId + optional title, strict — `sendExternally` rejected),
  artifact DTO (`artifactType`, `sourceKind`, `lineage[]`, status literal
  `DRAFT`).
- API (`analytics.service.ts`, member role): resolves the source per
  kind (outcome review / experiment + latest stats / analysis-or-metric /
  alert event / analysis), then delegates to the owning studio service
  — `DocumentsService.createDocument` (EXECUTIVE_SUMMARY / CUSTOM /
  RESEARCH_REPORT with templated ProseMirror content),
  `PresentationsService.createPresentation` (DRAFT deck, lineage in
  description), `TasksService.createTask` (TECHNICAL_INVESTIGATION with
  MANUAL source link to the alert event). Audit
  `analytics_report.drafted` per artifact. Module now imports
  Documents/Presentations/Tasks modules (no cycles).
- Web: `reports-panel.tsx` after AlertsPanel — kind select, source id,
  optional title, Draft report, result line with lineage.

## §3 Gates

| Gate                                    | Result     |
| --------------------------------------- | ---------- |
| Shared unit tests (`analytics.test.ts`) | 81/81 pass |
| Typecheck (turbo, 21 tasks)             | 21/21      |
| API + web build                         | pass       |
| E2E `analytics-reports.spec.ts`         | 1/1 pass   |

E2E repair during the wave: the UI re-draft hit the task duplicate
guard (same title + source link → 409); the UI attempt now uses a
distinct title, which is the intended product behavior.

## §4 Deferrals

- Scheduled/auto report drafting and external sending (blueprint:
  external sending requires authorization — not built).
- Artifact-side approval workflows stay in their owning studios.
