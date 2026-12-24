# 180 — Wave I2: Decision Reports, Digest & Pending-Review Dashboard (3.11.21 part 2)

Status: COMPLETE 2026-12-24. Blueprint §25 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.21 (I2).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live):
  `find_referencing_symbols` on `CanvasExportService` (export
  precedent) before designing; `get_diagnostics_for_file` on the
  new service → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): report payloads
  remain 0-saved class; NO-GO stands.

## §1 Verdict

Reports reflect actual decision/change states without inventing
approvals (blueprint gate, part 2): all seven report kinds derive
from recorded rows; distribution is export-only (JSON or markdown
download) — nothing is ever sent externally.

## §2 Design

- **Shared** (`decisions/reports.ts`): report kind enum (RECORD,
  COMPARISON, IMPACT, HISTORY, SCOPE_CHANGE, ROADMAP_IMPACT,
  DIGEST), sectioned report DTO, pending-review item DTO, pure
  `renderDecisionReportMarkdown`.
- **Service** (`decisions-reports.service.ts`): record (DTO +
  evidence/comment/revision counts), comparison (tradeoff engine),
  impact (frozen Wave B report → level/conflict sections), history
  (recorded revisions), scope-change (applied CRs + OUT_OF_SCOPE
  census), roadmap-impact (excluded-item drift + simulation count),
  digest (windowed created/updated counts, CR status groups, open
  detection/drift queues, pending reviews), pending-review list
  (PROPOSED/IN_REVIEW or ≥1 PENDING review).
- **Routes**: `GET /decisions/:id/report/{record,comparison,history}`,
  `GET /change-requests/:id/report/impact`,
  `GET /projects/:id/reports/{scope-change,roadmap-impact,digest}`,
  `GET /projects/:id/decisions/pending-review` — all with optional
  `?format=md` markdown download.
- **Web**: `decisions-reports-panel.tsx` (decision picker, report
  buttons, section rendering, client-side .md download from the
  same shared renderer) + client fns.

## §3 Tests / gates

| Gate                                              | Result                                                                                                                                                                                               |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (markdown renderer shape/disclaimer) | 104/104 pass (+1)                                                                                                                                                                                    |
| API build, web build                              | pass (fixed express type, impact name collision, duplicate client fn)                                                                                                                                |
| Typecheck (turbo)                                 | 21/21                                                                                                                                                                                                |
| E2E `decision-reports.spec.ts`                    | pass — all seven kinds from seeded recorded state (revisionCount ≥2, OUT_OF_SCOPE=1, digest created ≥1), md content-type + body, pending-review dashboard hit, outsider 404s, UI panel record report |
| Serena diagnostics (new service)                  | clean                                                                                                                                                                                                |

## §4 Deferrals

- Scheduled digest delivery — on-demand generator only; scheduling
  belongs to the jobs infra (3.10) when a decision-specific job is
  commissioned. Export-only per human-control rule regardless.
- Stakeholder summary prose (AI-written) — reports stay factual
  sections; narrative generation would need the §29 quality gate.
- PDF rendering — markdown/JSON only in v1.
