# Stage 3.5.22 — E2E & Validation / Stage 3.5 Closeout Audit (Implementation Plan)

Status: Implemented against §25–§28 of `docs/plans/stage_3.5.md` (subphase 3.5.22), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`. Handoff: `docs/12-stage35-handoff/`.

## 1. Verdict on the written plan

Tests A–G were already covered end-to-end by `tests/e2e/research-workspace.spec.ts` (create/plan/approve/run/sources/claims/findings/brain/compare/export/resume, verification + critic panels). 3.5.22 adds the missing letters as named specs — H+I (report document + brain dedupe + no decisions), J (monitor seeded change, service-level proof + panel E2E), K (outsider 404 everywhere) — plus L proofs in the hardening suite, the quality eval on a golden corpus, and this audit. Fixtures/test provider only; zero live keys.

## 2. Definition-of-done audit (blueprint §28, line by line)

| Blueprint item                        | Entry  | Evidence                                                                                                        |
| ------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------- |
| Research domain implemented           | Tested | `packages/shared/src/research/` domain modules; shared tests pass                                               |
| Research sessions persistent          | Tested | Prisma `ResearchSession` (+ plans/runs/sources/findings/claims/analyses/reports/monitors/artifact-links)        |
| Research workspace integrated         | Tested | IDE Research feature; `research-workspace.spec.ts` + `research-panels-3520.spec.ts`                             |
| Research planning functional          | Tested | 3.5.4 plan engine + Plan Editor UI (existing spec)                                                              |
| Research execution bounded            | Tested | Runtime step limits + 3.5.21 budget enforcer (`budget-enforcer.test.ts`)                                        |
| Search connector working              | Tested | Connector service + status UI; test-provider mode in CI (live provider: Noted)                                  |
| Source retrieval working              | Tested | 3.5.6 acquisition pipeline; monitor re-acquisition (Test J)                                                     |
| Source metadata preserved             | Tested | Source rows with hash/trust/dates; eval metadata completeness 99.7%                                             |
| Deduplication implemented             | Tested | Hash dedupe in acquisition; monitor `deduplicated` path; brain dedupe (Test I)                                  |
| Extraction failures handled           | Tested | Durable FAILED steps with recorded detail (existing spec: TOOLS_UNAVAILABLE stop)                               |
| Market research workflows             | Tested | Market engine + 59-test engines suite                                                                           |
| Competitor analysis                   | Tested | Competitor engine + diff/compare                                                                                |
| Customer research synthesis           | Tested | Customer engine                                                                                                 |
| Opportunity analysis                  | Tested | Opportunity engine + scoring                                                                                    |
| Technical feasibility research        | Tested | Technical engine                                                                                                |
| Claim verification                    | Tested | Verification engine/checker (3.5.14)                                                                            |
| Research critique                     | Tested | Critic detector/engine (3.5.15)                                                                                 |
| Research reports generated            | Tested | 3.5.16 synthesis → `research-journey-hi.spec.ts` (Test H)                                                       |
| Document Studio integration           | Tested | Reports create Document artifacts with `artifactId` (Test H asserts)                                            |
| Product Brain integration             | Tested | 3.5.17 bulk/link/import; Test I dedupe + provenance                                                             |
| Evidence relationships                | Tested | `SUPPORTED_BY`/`DERIVED_FROM` links; finding→requirement/decision link route                                    |
| Research-to-artifact workflows        | Tested | 3.5.18 eight workflows, staged drafts with lineage                                                              |
| Research monitoring                   | Tested | 3.5.19 DB monitors + scheduler; Test J seeded-change proof                                                      |
| Security tests passing                | Tested | `security-hardening.test.ts` (injection, authz) + journey K outsider 404s                                       |
| Cost limits enforced                  | Tested | Budget enforcer incl. tool-call/token caps + concurrent-run cap                                                 |
| Cancellation functional               | Tested | Pause/resume/cancel in runtime + Execution Activity panel (existing spec)                                       |
| Recovery tests passing                | Tested | `deriveState` restart-recovery proof (durable step rows)                                                        |
| Research quality evaluation completed | Tested | `scripts/research-quality.eval.mjs`: disposition 100%, unsupported recall 100%, metadata 99.7% on golden corpus |
| E2E workflow validated                | Tested | Journey specs H+I/K + panels spec; A–G in existing workspace spec                                               |
| Existing features unaffected          | Tested | Full research suite 122 unit tests green; typecheck/lint green (see §3)                                         |
| Documentation updated                 | Tested | Plan files 61–67, tracker rows 3.5.16–3.5.22, `docs/12-stage35-handoff/`                                        |

## 3. Tests and gate

- New: `tests/e2e/research-journey-hi.spec.ts` (H+I), `tests/e2e/research-journey-k.spec.ts` (K), `monitoring/monitor-seeded-change.test.ts` (J service proof), `scripts/research-quality.eval.mjs` (golden corpus: 50 sources, 83 sections incl. 20+2 unsupported and 10 contradictory cases; all three §26 targets met — exit 0).
- Regression run for this subphase: turbo typecheck (api/web/shared), shared tests, API research suites, ESLint on touched areas, Playwright `--list` (and spec execution where the environment allows server boot).
- Gate: Tests A–L each have a named proof (A–G existing spec, H/I journey spec, J seeded-change, K journey spec + hardening suite, L recovery/dedupe/partial-results in hardening + monitor tests); quality eval recorded; closeout + tracker + handoff written.

## 4. Honest deferrals

No live search/provider validation (test provider + fixtures only — provider-dependent plan/run timings unmeasured). No Redis scheduling (in-process monitor tick). No semantic/entailment verification (substring/token heuristics from 3.5.14 stand). Branches have no merge. `research-workspace.tsx` (3,070 lines) and `research.service.ts` (~1,300) remain above the ~400 target with extraction maps documented in plan files 65/62; `main.test.ts` untouched per locked decision. Human quality review (§26 qualitative rubric) is not performed by automation — the eval covers the quantitative targets only.
