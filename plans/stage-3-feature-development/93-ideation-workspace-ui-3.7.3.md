# Stage 3.7.3 — Ideation Workspace UI (Implementation Plan)

Status: Implemented against §7 of `docs/plans/stage_3.7.md` (subphase 3.7.3). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The shell already had an `Ideation` entry in `SECTIONS` (left sidebar) with the generic "arrives with its own feature phase" placeholder; this subphase replaces the placeholder with a real workspace following the Research shell pattern (navigator + workbench regions, stable aria-labels) so specs can target regions, not pixels.

## 2. Design

- **Routing**: `editor-area.tsx` renders `IdeationWorkspace` for the `section:Ideation` tab, beside `ResearchWorkspace`. No new tab kind.
- **Navigator** (`aria-label="Ideation navigator"`): capture form (title, raw description, problem area, target audience, one-constraint-per-line) + idea list (title + status per row, `aria-pressed` selection).
- **Workbench** (`aria-label="Ideation workbench"`): idea detail (status, version, raw text, constraints, saved clarifications), clarify action, concepts placeholder that swaps to the real panel in Wave B.
- **Client**: `apps/web/src/lib/api/ideation.ts` (`apiFetch` wrapper, same shape as `research.ts`).
- **States**: empty list hint, inline `role="alert"` errors, disabled submit while busy/empty — the standard IDE empty/loading/error treatment.

## 3. Tests and gate

| Gate                                                                   | Result             |
| ---------------------------------------------------------------------- | ------------------ |
| Web production build (`next build`, types valid)                       | pass               |
| E2E `ideation-workspace.spec.ts` (register → project → IDE → Ideation) | pass (Wave A spec) |

## 4. Honest deferrals

No concept/branch/comparison UI in this subphase — those panels arrive with their waves (B/C) on this shell. The navigator lists at most the API's 200 most-recent ideas; pagination is a Wave G hardening item if it ever matters.
