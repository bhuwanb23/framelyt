# 197 — Final Regression: Stage 3.13.1–3.13.12 (AI Presentation Studio)

Status: COMPLETE 2026-12-26. Blueprint §5 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13 (final).

## MCP evidence (this regression)

- Serena (`user-serena`): diagnostics clean `{}` on all touched
  files across Waves 1–12 (overviews/references before reads/edits).
- Headroom (`user-headroom`): `headroom_stats` at close-out —
  0 compressions / 0 saved (no structured bulk payloads needed it;
  proxy-unreachable warning is the known cosmetic stdio artifact).
- RTK: `rtk gain` = 75 commands, 36.5K tokens saved / 99.2%
  (global counter; unit runs collapsed to PASS/FAIL lines).
  Detached logs under `brag-output/work/req313-final-*.log`.

## §1 Verdict

Stage 3.13.1–3.13.12 is complete and green end to end: hybrid
ProductEntity presentation storage, the studio editor with
layouts/themes/templates, grounded AI narrative/generation/
editing, live visual bindings, and managed evidence references.
The full regression additionally surfaced and repaired two
pre-existing/adjacent issues (below) that no wave gate had caught.

## §2 Repairs made during regression

1. **`graph-contracts.test.ts` kind length 15 → 17.** Stage 3.13.2
   added PRESENTATION + SLIDE to `productEntityTypeSchema`;
   `graphNodeKindSchema` is that same schema by construction, so
   only the hardcoded count was stale.
2. **Migration `20261226120000_stage312_graph_change_proposals`.**
   The origin merge landed the 3.12.15 `GraphChangeProposal`
   model + service without migration SQL; the table was absent
   from dev.db and three `main.test.ts` graph cases 500-ed on
   create. Hand-written SQL mirrors schema.prisma exactly
   (12 columns, pkey, project/status index, no relations);
   `prisma migrate deploy` applied cleanly. Pre-existing merge
   gap, not a 3.13 regression — fixed here because the final
   gate owns the whole suite.

## §3 Gates

| Gate                    | Result                                                                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (full)     | PASS 149/149 (presentations subset 45/45)                                                                                                                                        |
| ai-core units           | PASS 16/16                                                                                                                                                                       |
| API units (full)        | PASS 432/432 (+1 pre-existing skip; first run 428/4 — see §2 repairs)                                                                                                            |
| Typecheck (turbo)       | 21/21                                                                                                                                                                            |
| Builds (shared→api→web) | PASS                                                                                                                                                                             |
| E2E presentation-\*     | PASS 11/11 spec files (data, studio, editor, layout, theme, template, narrative, generate, edit, visuals, evidence)                                                              |
| E2E prior regression    | PASS 15/15 tests (smoke ×9, decision-golden, decision-studio, impact-graph, requirements-workspace, roadmap-workspace, roadmap-golden) — `--workers=1`, env-pinned fake provider |
| Token-protocol evidence | Appended to `.cursor/rules/token-efficiency.mdc` (Serena usage, Headroom stats, RTK gain totals; mechanism claims only)                                                          |

## §4 Deferred (per blueprint, follow-up plan)

3.13.13–3.13.24: document-to-presentation conversion,
cross-studio generation, speaker-notes intelligence, quality
intelligence, living-presentation stale detection/auto-rewrite,
versioning/branching/diff UI, comments/collaboration,
PPTX/PDF/image export, presentation mode/sharing, advanced UX,
security/performance hardening, golden end-to-end validation.
Wave 1 contracts already stub speaker-notes fields and export
format enums so these land without schema breaks.
