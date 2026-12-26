# 201 — Wave 3.13.16: Quality Intelligence

Status: COMPLETE 2026-12-26. Blueprint §20 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.16.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on quality
  service and panel.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed output (shared PASS 57, API
  PASS 28); detached logs `brag-output/work/w16-*.log`.

## §1 Verdict

Deterministic quality checks run server-side over the real deck
payload — content, visual, and communication dimensions with
stable finding codes and slide/element anchors — and an optional
AI critique merges on top without ever replacing the grounded
findings. Unknown slide ids in AI output are dropped, never
trusted.

## §2 Design

- Shared `presentations/quality.ts`: `PresentationQuality*`
  schemas (severity/category/finding/report; prefixed to avoid
  the `documents.ts` `QualitySeverity` barrel collision). Pure
  engine `evaluatePresentationQuality({slides, tokens?})`:
  CONTENT (EMPTY_SLIDE, THIN_SLIDE, EXCESSIVE_TEXT,
  DUPLICATE_SLIDE jaccard ≥0.8, UNSUPPORTED_CLAIM regex with no
  references), VISUAL (OUT_OF_BOUNDS, OVERLAP >15%, LOW_CONTRAST
  vs theme background <3:1, MISALIGNED near-miss, CHART_UNREADABLE,
  BROKEN_IMAGE non-http(s)), COMMUNICATION (MISSING_TITLE,
  MISSING_NEXT_ACTION, NO_REFERENCES, TERMINOLOGY). Finding ids
  deterministic `CODE:slideId:elementId:suffix`.
- API `PresentationsQualityService`: GET deterministic report
  (viewer-level authz); POST review (member) runs the AI
  critique via bounded-repair `runStructured` — marker
  `PRESENTATION_QUALITY_JSON_REQUEST` LAST in a delimited CONTENT
  block, `PresentationQualityFinding` code `AI_CRITIQUE`, unknown
  slideIds dropped, dedupe by slideId+message prefix. Routes
  `GET /presentations/:id/quality`,
  `POST /presentations/:id/quality-review`.
- ai-core fake: one info finding per `Slide:` line. Collision
  found and fixed in-wave: the Stage 3.4.15 document-critique
  branch matches any source containing `QUALITY_JSON_REQUEST`;
  its guard now also excludes `PRESENTATION_QUALITY_JSON_REQUEST`
  (mirroring the existing REQUIREMENT_QUALITY exclusion).
- Web `quality-panel.tsx`: Run quality check + AI critique
  buttons, severity-grouped clickable findings that select the
  slide; mounted beside the speaker-notes panel (aria-label
  "AI speaker notes" vs "Presentation quality" — no collision).

## §3 Gates

| Gate                                 | Result                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared units `presentations.test.ts` | PASS 57/57 (quality fixtures: contrast math, seeded defects incl. OOB/OVERLAP/LOW_CONTRAST/UNSUPPORTED_CLAIM/EMPTY_SLIDE, duplicate-later-slide, clean deck) |
| API units (`src/presentations`)      | PASS 28/28 (3 quality-prompt tests: marker-last, delimited slides, critique-shape rules)                                                                     |
| Typecheck (turbo)                    | 21/21                                                                                                                                                        |
| E2E `presentation-quality.spec.ts`   | PASS (seeded-defect deck: finding codes incl. DUPLICATE_SLIDE + OOB slide anchor, slidesChecked=3, AI_CRITIQUE merged, UI panel)                             |
| Serena diagnostics (service, panel)  | Clean `{}`                                                                                                                                                   |

## §4 Deferrals

- Quality score/trend over revisions: versioning wave (3.13.18)
  owns history; a score can ride the snapshot then.
- Auto-fix offers (one-click overlap/contrast repair): advanced
  UX wave (3.13.22) with the edit-ops surface.
