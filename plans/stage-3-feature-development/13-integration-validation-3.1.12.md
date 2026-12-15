# Subphase 3.1.12 — Integration and Validation

Status: **Done Dec 15, 2026.**
Date: Dec 15, 2026. Prerequisite: 3.1.1–3.1.11 done.
Gates: build 15/15, typecheck 21/21, lint 15/15, all package tests 30/30, E2E 16 passed, secret scan 321 files. API perf baseline: all 7 targeted rows PASS. Seed run twice with no duplicates.
Differences from the plan text (test follows real UI): the AI panel cannot create a staged change (read-only steps in every mode), so the test creates the staged change through the Stage 2 agent API, submits the DRAFT approval, then reviews it in the UI. Recorded in `docs/10-stage3-1-handoff/01-integration-validation.md`.
Web unit tests: not added. No web test runner exists; adding one needs new config/setup. Documented honestly in the validation doc matrix. Component proof stays E2E.
Perf misses recorded: explorer first-open 177 ms vs < 100 ms target (cold editor load, not cached). Tab round trip 96 ms, palette 23 ms, initial load 243 ms, search 66 ms, resize 61.7 FPS.
Handoff: `docs/10-stage3-1-handoff/01-integration-validation.md`, `02-known-limitations.md`, `03-final-stage31-check.md`, `shot-312-ide-shell.png` (viewed).
No product feature code changed. No new tables. No new endpoints.

## 1. Goal (from user)

Verify the complete IDE experience against the Stage 2 platform. One end-to-end scenario on the StudyLoop demo project, a test matrix (unit, component, API integration, E2E, security, accessibility, reliability, regression), and measured performance against the given targets. These are initial targets to benchmark on representative hardware and data, not guarantees.

## 2. What exists today (verified in code)

- Stage 2 has one full StudyLoop API test (`apps/api/src/main.test.ts`, Phase 2.12). It chains workspace → entities → artifact → context → AI → agent → approval → audit. It does not drive the IDE UI.
- The seed (`packages/database/prisma/seed.ts`) creates only a demo user, workspace, and empty project. No StudyLoop content.
- E2E has 15 tests: smoke (9), assistant (1), status center (1), accessibility (4). No single test walks the whole IDE scenario in order.
- `apps/web` has no unit or component test runner (`test` script prints "no tests yet"). Component behavior is covered only through E2E.
- `scripts/perf-baseline.mjs` times API calls against targets (N=20, median/p95). It does not measure UI timings (tab switch, palette open, explorer, resize frame rate, initial load).
- Cross-workspace isolation is proven at API level in the Stage 2 suite (outsider 404). No UI-level outsider check exists.
- Session restore, palette, search, resize, status center, and accessibility are each proven by their own subphase tests, never in one continuous user story.

## 3. Lock for 3.1.12 (smallest honest build)

### StudyLoop demo content

- Extend the seed with a repeatable StudyLoop set under stable ids: workspace, project "StudyLoop", research-notes artifact, spec artifact, one SOURCE entity, one REQUIREMENT entity ("Remind students about due dates"), and knowledge text with the same key words. Upserts only; re-runs create no duplicates. This seed is for a local manual demo. The seeded demo user has no password row, so the E2E test cannot sign in as that user.
- The E2E scenario therefore builds its own StudyLoop copy with a fresh account (fast API calls for content setup, real UI for every user step). Same names and shape as the seed, so the manual demo and the test tell the same story.

### One E2E scenario (`tests/e2e/integration.spec.ts`)

Steps in user order, each step asserted on screen:

1. Sign up, create workspace, create project "StudyLoop" (UI).
2. Create content through the API: research artifact, spec artifact (DRAFT), SOURCE + REQUIREMENT entities, knowledge ingest text (API setup, not a UI claim).
3. Open the IDE. Explorer group expands (UI).
4. Open the research artifact tab. Open the spec artifact tab.
5. Switch between the two tabs. Editor content matches each tab.
6. Edit the spec artifact and save with Ctrl+S. Saved text shows.
7. Open the AI assistant. Ask mode: ask about the active artifact. Run completes and the panel shows the real run result text.
8. Agent mode: start an authorized agent operation on the DRAFT spec. Monitor it in the bottom panel Agent logs tab until Completed.
9. Review the proposed change: pending approval appears in Activity, Review link opens the Overview approvals panel, owner approves and applies. Reopen the spec tab and see the proposal text as saved content.
10. Search for the requirement with Ctrl+Shift+F. Open the hit. Entity preview shows the requirement.
11. Resize the sidebar with the keyboard handle. Value changes.
12. Reload the page. Tabs, edited text, and panel state are restored.
13. Security step: sign out, sign up a second user. Open the StudyLoop IDE URL directly: the not-found block shows. API list call with the outsider cookie returns 404. No StudyLoop title is visible anywhere.

If step 9's approval UI differs from this shape in real code, the test follows the real UI and the plan file records the difference. No fake steps.

### Performance measurements (benchmark, then gate what is stable)

- In the same spec, measure with `performance.now()` and assert the user targets: palette open < 100 ms, explorer open → tab visible < 100 ms, cached tab switch < 100 ms, search fill → hit visible < 1000 ms. Take the median of 3 tries for palette/tab/explorer to avoid one-off load spikes.
- Initial IDE load: measure goto → IDE shell visible in the scenario setup and assert < 3000 ms. Report the number.
- Panel resize frame rate: count `requestAnimationFrame` ticks during a 500 ms keyboard-resize burst and report the derived FPS. Assert only a floor (> 30) and label 60 FPS as measured-not-gated if the machine cannot prove it. Honest numbers go in the validation doc either way.
- API timings: run `scripts/perf-baseline.mjs` against the local API and record the printed table in the validation doc. Its existing targets already cover search < 1000 ms.

### Unit and component rows

- Add Vitest to `apps/web` as a dev dependency with pure-logic tests only where logic already stands alone (layout clamp/limits, command filtering, tab order helpers). No refactor of components to force testability.
- If a piece of logic is not extractable without risk, say so in the validation doc and point at the E2E coverage instead. Do not claim unit coverage that does not exist.
- Component behavior (explorer, editor, assistant) stays proven by E2E, now including the full scenario. Record this honestly in the matrix.

### Validation docs

- New folder `docs/10-stage3-1-handoff/` mirroring Stage 2 style:
  - `01-integration-validation.md` — the scenario trace (each step → test → result), the test matrix with proof per row, and the performance table (target vs measured, machine noted).
  - `02-known-limitations.md` — what 3.1 still does not prove: no real AI provider, no Redis/Docker live tests, in-process async runs, keyword search only, no toast system, no WCAG certification, seeded demo user cannot sign in.
  - `03-final-stage31-check.md` — gate list with real numbers from this run, and the §18-style verdicts (Docker not done, CI workflow written but never run on GitHub).
- One screenshot of the real IDE shell from the scenario run, viewed by eye, noted in `01` (shell seen on screen, per the overview gate).

### Boundaries

- No product feature changes in 3.1.12. Fixes allowed only when the scenario exposes a real defect; each fix gets named in the plan file status.
- No new tables, no new endpoints. Seed extension only.
- Performance misses are reported as misses with numbers. Targets are benchmarks on this machine (local Windows, SQLite, test AI provider), not production guarantees.

## 4. Tests and gates

- New E2E `tests/e2e/integration.spec.ts` (expect 16+ tests total).
- Web unit tests if extractable logic is found; otherwise documented honestly.
- Full gates: format, build, typecheck, lint, all package tests, E2E, secret scan, perf baseline run.
- Update this file, tracker, architecture doc. No commit unless user asks.
