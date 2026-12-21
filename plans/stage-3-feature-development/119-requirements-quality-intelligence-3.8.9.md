# Stage 3.8.9 — Requirements Quality Intelligence (Implementation Plan)

Status: Implemented against §13 of `docs/plans/stage_3.8.md` (subphase 3.8.9). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the Challenge Mode pattern (3.7.9) as the template: findings are candidates for a human reviewer, never verdicts. Two layers, deliberately asymmetric — deterministic structural checks are cheap, exact, and always run; the AI critique adds semantic judgment but its output is merged _under_ the deterministic findings (same dimension+title ⇒ deterministic wins) and capped, so a fluent-but-wrong model response can never bury a concrete structural defect.

## 2. Design

- **Deterministic checks** (`deterministicQualityFindings`, pure + unit-probed): no rationale (TRACEABILITY/HIGH), no acceptance criteria without recorded exception (TESTABILITY/HIGH), no verification method (TESTABILITY/MEDIUM), vague/subjective term from a fixed vocabulary regex (AMBIGUITY/HIGH — suggestion asks the team to choose a measurable target, never invents numbers), unnamed target user (COMPLETENESS/MEDIUM), description under 30 chars (CLARITY/LOW), ≥3 "and" bundling (ATOMICITY/LOW).
- **AI critique** (`qualityPreview`): bounded repair loop with exact shape block; marker `REQUIREMENT_QUALITY_JSON_REQUEST` last in the prompt. Findings merged by dimension + normalized title, deterministic first, total capped at 40.
- **Persistence:** `RequirementAnalysis` rows (kind=QUALITY, resultJson with findings + counts). Each finding carries a stable id and `OPEN|RESOLVED` status; resolve/reopen flips status in place (member role required) — history preserved, not deleted.
- **UI:** quality panel runs analysis on demand, lists latest analysis with dimension/severity/source badges and Resolve/Reopen per finding.

Cross-cutting fix landed here: the ai-core fake's document-quality block (`QUALITY_JSON_REQUEST`, Stage 3.4.15) silently overwrote the requirements-quality payload because `REQUIREMENT_QUALITY_JSON_REQUEST` contains that substring. Guarded the 3.4.15 branch with `!source.includes("REQUIREMENT_QUALITY_JSON_REQUEST")` — the proven 3.4 contract is unchanged for documents. Also landed: the requirements workspace list-load race (stale-response sequence guard + latest-value refs + refetch-after-create) and a visible error instead of a silent no-op when creating with empty title/description.

## 3. Tests and gate

| Gate                                                                                                               | Result |
| ------------------------------------------------------------------------------------------------------------------ | ------ |
| MiMo probe `req-wavec-probe.mjs` (6 deterministic incl. vague term + 7 AI findings merged; resolve→RESOLVED)       | pass   |
| Fake-provider reproduction `req-wavec-fakeprobe.mjs` after the marker-collision fix (201; deterministic+AI merged) | pass   |
| E2E `requirements-intelligence.spec.ts` (vague req: No rationale / Vague term / No criteria shown; resolve→Reopen) | pass   |
| Regression `requirements-workspace` + `requirements-capture` specs; typecheck 21/21                                | pass   |

## 4. Honest deferrals

The vague-term vocabulary is a fixed regex list — it catches common subjective wording, not domain-specific ambiguity (that is the AI critique's job, and its findings stay advisory). No trend tracking across analyses yet (each run is a fresh record; compare/diff surfaces with versioning in Wave E).
