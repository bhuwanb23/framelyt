# 3.1.12 Integration validation — IDE against Stage 2

Date: Dec 15, 2026.
Machine: local Windows, system Chrome, SQLite file database, test AI provider.
The numbers below are measured on this machine only. They are not production guarantees.

## Scenario trace

Test: `tests/e2e/integration.spec.ts` (one continuous scenario). Content setup and the
staged-change creation use API calls. Every user step uses the real UI.

| Step | What happens                                                                 | Proof in the test                                                                                                                                                             |
| ---- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Sign up, create workspace, create project "StudyLoop"                        | UI forms; URL holds workspace id                                                                                                                                              |
| 2    | Create research artifact, spec artifact, SOURCE, REQUIREMENT, knowledge text | API calls, each asserted ok                                                                                                                                                   |
| 3    | Open the IDE                                                                 | IDE shell visible; URL holds workspace and project ids                                                                                                                        |
| 4    | Open research artifact tab, then spec artifact tab                           | Real tab roles visible                                                                                                                                                        |
| 5    | Switch between tabs                                                          | Editor value matches each tab                                                                                                                                                 |
| 6    | Edit the spec, save with Ctrl+S                                              | Dirty mark on tab clears                                                                                                                                                      |
| 7    | Ask mode: ask about the active artifact                                      | Panel shows "Completed."                                                                                                                                                      |
| 8    | Agent mode operation on the DRAFT spec; monitor in bottom panel Agent logs   | "Completed." in panel and logs                                                                                                                                                |
| 9    | Review the proposed change                                                   | Pending approvals count rises; Review in Overview opens the Approvals panel; Approve (and Apply if shown) applies; closing and reopening the spec tab shows the proposal text |
| 10   | Search Ctrl+Shift+F for the requirement, open the hit                        | Requirement tab opens                                                                                                                                                         |
| 11   | Resize the sidebar with the keyboard handle                                  | Width grows by at least 40 px                                                                                                                                                 |
| 12   | Reload the application                                                       | Tabs, edited text, panel state restored                                                                                                                                       |
| 13   | Security: second user opens the StudyLoop IDE URL                            | "Project not found" block; API list 404; no StudyLoop titles on screen                                                                                                        |

Recorded differences from the plan text (real UI behavior, test follows it):

- The AI panel cannot create a staged change. It sends fixed read-only steps in every mode.
  So the test creates the staged change through the Stage 2 agent API, submits it, then reviews
  it in the UI. This is the same boundary used by the 3.1.10 retry.
- An agent change starts as a DRAFT approval. The bottom panel counts only SUBMITTED and
  UNDER_REVIEW approvals. The test submits through the API first.
- The bottom panel loads approvals on mount only. The Refresh button reloads activity, not
  approvals. The test reloads the page once so the panel sees the submitted approval.
- An already-open editor keeps its loaded draft after approval applies. The test closes the
  tab and reopens it from the explorer to load the applied content.
- Search results open by clicking the matching option row. ArrowDown + Enter can land on a
  different row (project or knowledge hit), so the test clicks the requirement row.

## Test matrix

| Category        | Required validation                      | Proof                                                                                                                                                                                                                                                                               | Result                               |
| --------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Unit            | Commands, tabs, layout state             | No web unit runner exists. Layout limits are constants in `types/ide.ts`; clamp logic sits inside the session hook in `ide-context.tsx`. Adding Vitest to web would need new config and path setup, which is a risky change for validation only. Behavior is proven by E2E instead. | Documented honestly; not claimed     |
| Component       | Explorer, editor, assistant              | E2E: explorer open/rename/archive (`smoke`), editor edit/save/switch (`smoke`), assistant Ask/Agent runs (`assistant`, `integration`)                                                                                                                                               | Pass                                 |
| API integration | Artifacts, search, agent runs            | Playground suite in `apps/api/src/main.test.ts` (artifact lifecycle, keyword + workspace search, agent runs, staged changes, approvals); scenario setup uses the same endpoints                                                                                                     | Pass                                 |
| E2E             | Complete IDE workflow                    | `tests/e2e/integration.spec.ts` walks steps 1–13 in order                                                                                                                                                                                                                           | Pass                                 |
| Security        | Cross-workspace isolation                | Step 13: outsider sees not-found block, API 404, no titles. API suite proves outsider 404 on artifacts, entities, runs, approvals, search                                                                                                                                           | Pass                                 |
| Accessibility   | Keyboard and screen-reader support       | `tests/e2e/accessibility.spec.ts`: axe zero critical and zero serious on IDE and palette (color-contrast rule disabled in axe), keyboard palette → create → Ctrl+S → handle resize                                                                                                  | Pass, with the stated axe limit      |
| Reliability     | Refresh, reconnect, error recovery       | Step 12 reload restore; 3.1.9 session tests (corrupt data fallback, reset); gate error Try again; assistant error role alert with Retry. Restart/reconnect of in-process runs is not live-tested                                                                                    | Pass for in-process equivalents only |
| Regression      | Stage 1 and Stage 2 tests remain passing | Full gates in `03-final-stage31-check.md`                                                                                                                                                                                                                                           | See final check                      |

## Performance (measured this run)

Targets were given as initial benchmarks. UI timings use `performance.now()` style
`Date.now()` measurements inside the scenario. Tab, palette, and explorer timings are the
median of 3 tries where noted; the recorded values below come from one passed run.

| Operation                                                 | Target      | Measured                            | Verdict                                                                |
| --------------------------------------------------------- | ----------- | ----------------------------------- | ---------------------------------------------------------------------- |
| Workspace initial load (goto → IDE shell visible)         | < 3000 ms   | 243 ms                              | Pass                                                                   |
| Explorer interaction (click row → tab visible)            | < 100 ms    | 177 ms (single try)                 | Miss on this run; first open includes editor load, not a cached switch |
| Tab switching, cached artifacts (median of 3 round trips) | < 100 ms    | 96 ms per round trip (two switches) | Pass for the round trip on this machine                                |
| Command palette opening (median of 3)                     | < 100 ms    | 23 ms                               | Pass                                                                   |
| Local panel resizing                                      | Near 60 FPS | 61.7 FPS (rAF count over 500 ms)    | Pass; only a > 30 FPS floor was gated in the test                      |
| Search results (indexed sample data)                      | < 1000 ms   | 66 ms to hit visible                | Pass                                                                   |

Explorer note: 177 ms is one cold open measured from the row click to the tab becoming
visible. It includes first editor mount and data load. The < 100 ms target fits cached
interaction better than first open. Recorded as a miss, not hidden.

API baseline: `scripts/perf-baseline.mjs` against the local API (N=20, median/p95).

| Operation                      | Median  | p95     | Target       | Result |
| ------------------------------ | ------- | ------- | ------------ | ------ |
| Workspace retrieval            | 7.0 ms  | 8.2 ms  | < 300 ms     | PASS   |
| Entity retrieval               | 7.8 ms  | 9.1 ms  | < 300 ms     | PASS   |
| Artifact metadata retrieval    | 9.7 ms  | 11.3 ms | < 300 ms     | PASS   |
| Relationship traversal (trace) | 10.3 ms | 23.2 ms | < 500 ms     | PASS   |
| Knowledge retrieval (search)   | 8.6 ms  | 10.6 ms | < 1000 ms    | PASS   |
| Change impact analysis         | 14.2 ms | 16.1 ms | < 1000 ms    | PASS   |
| Agent tool dispatch (ask read) | 88.3 ms | 99.7 ms | < 500 ms     | PASS   |
| AI generate (test provider)    | 8.1 ms  | 10.9 ms | measure only | n/a    |

## Seed

`packages/database/prisma/seed.ts` now also creates a StudyLoop set for a local manual demo:
project "StudyLoop", research-notes artifact, spec artifact, one SOURCE, one REQUIREMENT
("Remind students about due dates"), and one knowledge chunk, under stable ids. The seed was
run twice in this validation. Counts after two runs: 2 artifacts, 2 entities, 1 chunk, 1 revision
per artifact. The seeded demo user has no password row, so you cannot sign in as it. The E2E
test builds its own StudyLoop copy with a fresh account.

## Screenshot

`shot-312-ide-shell.png` in this folder shows the real IDE shell from a scenario run:
top bar, explorer with Documents (2), the StudyLoop spec tab open in the editor, the AI
assistant panel, and the status bar. Viewed by eye during this validation.
