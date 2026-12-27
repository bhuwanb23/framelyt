# 231 — Product Analytics Collaboration & Advanced UX (3.14.22)

Status: complete (Wave 10 of the Stage 3.14.13–24 completion slice)
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.14.22

## MCP evidence

Serena `user-serena` live; targeted reads via symbol/line-bounded
access. Headroom `user-headroom` live, 0 compressions this wave
(payloads small). RTK explicit-prefix throughout.

## §1 Verdict

Collaboration ships by reusing Stage 3.15 infrastructure (unified
comments with mentions/notifications/realtime, structured review
requests) instead of duplicating it — additive ANALYSIS/DASHBOARD
target types only. The four high-end views (Metric Inspector, Explain
This Chart, Analysis Notebook, Outcome Timeline) are live.

## §2 Design

- Shared: additive `ownerId` on metric payload + create/update inputs +
  MetricDto (nullable; ownership changes do not bump
  `definitionVersion`); ANALYSIS/DASHBOARD in `commentTargetTypeSchema`;
  bookmark/notebook/inspector/explain/timeline contracts plus
  analytics comment/review input schemas.
- Prisma: `AnalyticsBookmark` (unique user+target) and
  `AnalyticsNotebookEntry` tables; migration
  `20261226171800_stage314_collab`.
- API: `CommentsService.resolveTarget` + `ReviewsService.resolveTarget`
  gained ANALYSIS/DASHBOARD cases (two-step project lookup — analytics
  side tables have no project relation). Analytics service proxies
  after project-access + in-project target checks (member gate for
  comments enforced by the collaboration service). Bookmarks are
  idempotent-create. Notebook entries execute the attached
  analysis/metric at write time and persist the result summary.
  Inspector composes metric + quality + versions. Explain builds a
  templated summary from actual series numbers under the test
  provider; the LLM path reuses the Wave 5 grounding/causal checks
  and falls back with an explicit limitation. Timeline merges
  decisions, milestones (release markers — no RELEASE entity type
  exists), experiments, outcome reviews, approved learnings, and the
  latest observation per metric.
- Web: `collab-panel.tsx`, `inspector-panel.tsx`, `timeline-panel.tsx`
  mounted after ReportsPanel.

## §3 Gates

| Gate                                    | Result               |
| --------------------------------------- | -------------------- |
| Shared unit tests (`analytics.test.ts`) | 83/83 pass           |
| Typecheck (turbo, 21 tasks)             | 21/21                |
| API + web build                         | pass                 |
| E2E `analytics-collab.spec.ts`          | 1/1 pass (first run) |

## §4 Deferrals

- Threaded comment replies UI (parentId supported in the contract).
- Shared dashboards beyond existing dashboard CRUD (Wave 8 slice-1).
