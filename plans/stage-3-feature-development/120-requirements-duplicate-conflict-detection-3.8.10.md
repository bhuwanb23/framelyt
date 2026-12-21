# Stage 3.8.10 — Duplicate & Conflict Detection (Implementation Plan)

Status: Implemented against §14 of `docs/plans/stage_3.8.md` (subphase 3.8.10). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Deterministic candidate generation first (exact/normalized matching + token overlap server-side), AI semantic verdicts only for candidates — the model never scans the whole backlog unsupervised. One deliberate strengthening over the blueprint text: two _deterministic presets_ (exact normalized-title match ⇒ DUPLICATE; obligation-word XOR negation-word across descriptions ⇒ CONFLICT) override the AI kind at confidence 1.0. These are provable from the text alone, and the E2E spec depends on them for determinism under the fake provider; everything else is the AI's RELATED/DUPLICATE/CONFLICT judgment at stated confidence.

## 2. Design

- **Candidates:** pure helpers (`tokenize` len≥4 with stopwords, `jaccard`, `candidatePairs` — titleSim≥0.5 OR allSim≥0.3 OR ≥3 shared significant tokens; sorted by similarity, capped 20 pairs over the latest 200 requirements).
- **Verdicts:** `dedupeCompare` sends labeled pairs (`Pair Pn:` lines, marker last) to the gateway with bounded repairs; presets win kind+confidence where they fire. Persisted as `RequirementAnalysis` kind=DEDUPE (entityId null — pairs span two requirements).
- **Resolution is user-controlled:** MERGED (earlier-created wins; loser's criteria unioned copy-forward deduped by normalized text; loser lifecycle→ARCHIVED; SUPERSEDES relationship winner→loser stamped; audit `requirement.duplicate_merged`), KEEP_SEPARATE, INTENTIONAL, DISMISSED — each with optional rationale appended to the pair record.
- **UI:** scan panel with pair cards (`REQ-x vs REQ-y`, kind badge, similarity %), resolution select + Apply per pair.

## 3. Tests and gate

| Gate                                                                                                                                           | Result |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| MiMo probe (REQ-002 vs REQ-004 DUPLICATE preset sim=1 conf=1; REQ-003 vs REQ-004 CONFLICT preset; merge archived loser)                        | pass   |
| Fake-provider probe (same pairs detected via presets; AI verdicts for the rest)                                                                | pass   |
| E2E `requirements-intelligence.spec.ts` (scan shows DUPLICATE+CONFLICT; MERGED via UI; API: pair MERGED mergedIntoId=winner, REQ-003 ARCHIVED) | pass   |

## 4. Honest deferrals

Candidate generation is capped (latest 200 requirements, top-20 pairs) — fine at current scale, recorded honestly rather than hidden. The obligation/negation preset is a heuristic over a small word list; it can misfire on unusual phrasing, which is exactly why resolution stays human-controlled and every verdict carries its confidence. No fuzzy title _suggestions_ at create time (the dedupe badge on capture, 3.8.4, covers that surface).
