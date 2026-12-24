# 184 — Wave L: Golden WhatsApp E2E + §29 Quality Metrics (3.11.24)

Status: COMPLETE 2026-12-24. Blueprint §28 golden scenario + §29
quality fixtures (stage_3.11.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.11.24 (L).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live):
  `get_diagnostics_for_file` on the one touched app file
  (`apps/web/src/lib/api/decisions.ts`) after triage — clean (`{}`).
  Triage during this wave surfaced a pre-existing brace imbalance in
  that file (stray `}` after `createDecisionComment`, missing closing
  brace at EOF — an earlier-wave same-file race); fixed and verified
  by full typecheck 21/21.
- Headroom (`project-0-framelyt-headroom`, live): golden-run output
  handled via bounded detached-log slices; `headroom_stats` totals:
  63 in / 63 out / 0 saved overall — NO-GO stands (see
  `.cursor/rules/token-efficiency.mdc` evidence).

## §1 Verdict

The §28 golden scenario passes end-to-end in one test
(`tests/e2e/decision-golden.spec.ts`, fake provider, `--workers=1`),
and every deterministic §29 metric lands at its target value:

```json
{
  "schemaValidity": { "valid": 8, "total": 8 },
  "invalidApprovalsAccepted": 0,
  "unapprovedModifications": 0,
  "duplicateEffects": 0,
  "fabricatedCitations": 0,
  "fabricatedPotentialIds": 0,
  "directRecall": 1,
  "diffCorrectness": 1,
  "historicalCorrectness": 1,
  "partialVisibility": 1,
  "historyPreserved": true
}
```

## §2 Design

Single test walks all 14 §28 steps against real HTTP: fixtures
(requirement/roadmap/item/task) → capture DRAFT + evidence →
PROPOSED→IN_REVIEW→APPROVED (reviewer) → connect (SUPPORTS/RELATES_TO/
IMPLEMENTS) → explain + challenge → CR propose (original decision
version unchanged) → analyze → simulate DELAY + REMOVE_ITEMS
(canonical versions unchanged) → generate operations → unauthorized
approve probes (viewer 403, requester 400/403, zero effects) →
reviewer approve → idempotent apply + replay (same application id)
→ per-op verification (read-back versions; REVIEW_FLAGged roadmap
item flag-only, not rewritten) → time travel (v1 exact, v999 honest
gaps, lifecycle diff MATERIAL) → partial-failure sub-case
(PARTIALLY_APPLIED with ≥1 FAILED + ≥1 APPLIED, decision title
untouched).

Metric definitions (honest, as coded in the spec):

- `schemaValidity`: every `getDecision` + capture response this run
  parses against the frozen decision schema (8/8).
- `directRecall`: seeded roots (requirement, initiating decision)
  represented in the frozen impact report. The B1 engine lists
  impacted nodes and excludes seed roots themselves (they appear as
  path origins), so recall counts nodes ∪ path origins.
- `diffCorrectness` / `historicalCorrectness` / `historyPreserved`:
  time-travel diff flags the lifecycle change at MATERIAL+;
  beyond-range reconstruction reports `exact:false` with gaps;
  history starts at v1 and v1 reconstructs exactly.
- `partialVisibility`: in the partial sub-case every operation has a
  terminal per-op result visible after apply.
- `fabricatedCitations`: explain refs that name a specific entity
  (proper-noun title or id-like token) matching nothing seeded.
  Generic descriptors (fake provider returns "Entities linked to
  this decision") name no entity and are not counted.
- `fabricatedPotentialIds`: POTENTIAL-level nodes outside the seeded
  candidate set.

## §3 Gates

| Gate                                 | Result                             |
| ------------------------------------ | ---------------------------------- |
| Golden E2E `decision-golden.spec.ts` | PASS (14 steps + partial sub-case) |
| §29 metrics                          | All at target (see §1 JSON)        |
| Typecheck (turbo)                    | 21/21 (after brace repair)         |
| Serena diagnostics `decisions.ts`    | Clean `{}`                         |

Iterated fixes this wave were spec-only (challenge result shape
`challenges[]`, engine seed-root representation, citation metric
definition) plus the one app-file brace repair above.

## §4 Deferrals

- The full synthetic 100-record §29 dataset is not materialized as a
  standalone corpus; the golden scenario plus per-wave deterministic
  fixtures (detection/impact/application/drift suites) cover the
  deterministic gates. Semantic precision/recall beyond the golden
  flow is reported honestly — no perfect-detection claim.
- Golden run uses the fake provider; a real-provider (MiMo/Ollama)
  pass of the same spec remains a follow-up, as do production-scale
  datasets (see plan 183 deferrals).
