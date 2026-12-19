# Stage 3.5.20 — Research UX & Human Controls (Implementation Plan)

Status: Implemented against §23 of `docs/plans/stage_3.5.md` (subphase 3.5.20), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

The workspace already contained much of the required surface (Plan Editor with PATCH edit, Execution Activity with step poll + pause/resume/cancel, claim review, source comparison) — those are extended, not rebuilt. The missing pieces were the 3.5.16–3.5.19 surfaces (reports, brain bulk actions, artifact workflows, monitors) and branches. The 3,375-line `research-workspace.tsx` is split _as touched_: constants/formatters and the bounded Verification, Critic, and Execution Activity sections are extracted now; the remaining inline sections are scheduled with a concrete module map (§4) rather than a risky big-bang refactor.

## 2. Design

**Extraction (behaviour-preserving pure moves, typechecked):**

- `research-constants.ts` (72 lines): capability/kind/trust/status tables + `SessionBundle`.
- `research-format.tsx` (53): `StatusChip`, `formatTime`, `formatFigureAmount`, `summarizeStepDetail`.
- `verification-panel.tsx` (127) and `critic-panel.tsx` (132): typed props (`VerificationAnalysisDto` / `CriticAnalysisDto`).
- `execution-activity-panel.tsx`: the live timeline — runs, coverage, per-step detail, and human controls (execute step / run to completion / pause / resume / cancel / toggle steps) as callback props.

**New panels (self-contained, mounted for the active session):**

- `reports-panel.tsx`: generate any of the 8 report types (3.5.16), list reports with section/limitation counts.
- `artifacts-panel.tsx`: run any of the 8 research-to-artifact workflows (3.5.18); outputs are staged drafts.
- `monitors-panel.tsx`: create/pause/resume/delete monitors (3.5.19), check-now with change surfacing.
- `branches-panel.tsx`: create/list lean branches; branches appear in the Navigator and support the existing compare.

**Client:** `apps/web/src/lib/api/research-extensions.ts` (134 lines, sibling of `research.ts`) covers reports, brain bulk/link/import, artifacts, monitors, branches.

**Branches backend:** `parentSessionId` self-relation on `ResearchSession` (+ migration `20261218210000`). `branches/clone.service.ts` clones identity fields + limits + latest plan (fresh version-1 DRAFT plan); runs/sources/findings are not copied. Routes `POST/GET research/:id/branches` in `research-branches.controller.ts`. No merge (3.4.18 precedent) — comparison uses existing investigation compare.

**Human controls:** pause/resume/cancel already existed in Execution Activity and are preserved verbatim in the extracted panel; approve/reject findings and claim review were already present in the Findings/Claims sections.

## 3. Tests and gate

- `branches/clone.service.test.ts`: clone copies identity + limits, points at parent, copies latest plan as v1, honours explicit title, no-plan case, outsider rejected before any write, invalid input rejected (4 tests pass).
- `tests/e2e/research-panels-3520.spec.ts`: create investigation → all four new panels mount → create monitor → generate report (limitations stated) → branch → clone listed and Navigator shows 2 sessions.
- Gate per blueprint: a user can watch (Execution Activity), understand (Plan/engines sections), inspect evidence (existing panels), and control (pause/resume/cancel) a run end-to-end. Web + API typecheck green; ESLint clean on all new files.

## 4. Honest deferrals

`research-workspace.tsx` is reduced 3,473 → 3,070 lines but is **not yet ≤ ~400**. Remaining inline sections, in extraction order for the follow-up pass (each is comment-delimited and frozen by `tests/e2e/research-workspace.spec.ts`): Plan editor → `plan-editor.tsx`; Sources + acquisition → `sources-panel.tsx`; Evidence repository + claims → `evidence-inspector.tsx` / `claims-panel.tsx`; Market/Competitor/Customer/Opportunity/Technical engines → `analysis-panel.tsx` (+ per-engine panels); Findings → `findings-panel.tsx`; Navigator → `research-navigator.tsx`; shared state → `use-research-session.ts` / `use-research-run.ts` hooks under `features/ide/hooks/`. No merge for branches. "Request deeper investigation" remains available via queue-run on an approved plan (a dedicated finding-scoped run variant is not added).
