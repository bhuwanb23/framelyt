# Stage 3.9.19 — Roadmap Sharing & Export (Implementation Plan)

Status: Implemented against §23 of `docs/plans/stage_3.9.md` (subphase 3.9.19). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound with the locked format scope: server-side JSON/CSV/SVG in 3.9, PDF/PNG deferred to Document/Canvas studios (§23's own integration note). Audiences (executive/engineering/release) are projections over the same document builder, and the shareable read-only view is a token-gated public projection of canonical data — the acceptance gate ("accurately represent the selected baseline, filters, and planning assumptions") holds because baseline exports render from the immutable snapshot, including its lifecycle + source attribution footer.

## 2. Design

- **Export document** (`RoadmapsExportService.buildDocument`): canonical rows or baseline snapshot → audience filter (EXECUTIVE: milestones/releases; RELEASE: releases+milestones+their descendants; ENGINEERING: everything non-CANCELLED), field projection per audience (executive drops estimates/owners/priority/deps; release keeps estimates), dependency titles resolved for engineering, summary counts over the exported set, source attribution `{type, baselineId, baselineName}` + lifecycle.
- **Rendering:** JSON = the document; CSV = audience column sets with RFC-style quoting; SVG = deterministic timeline (sorted dated rows ≤40, status palette, XML-escaped titles, footer `Source: … · Audience: … · Lifecycle: … · Generated: …`). Download via `@Res` binary pattern (documents controller precedent) with attachment filename `slug-audience.ext`.
- **Shares:** `roadmap_shares` stores SHA-256(token) only (32-byte base64url token, plaintext returned once); optional expiry in days (0 = immediate); revoke idempotent; list DTOs never expose token/hash. Public `GET public/roadmaps/:token` has NO auth guard (sole unauthenticated roadmap surface) and answers uniform 404 for invalid/revoked/expired; view = executive projection (roadmap + milestones + item summaries) of canonical state.
- **Panel:** format/audience/source selects (baselines listed), blob download, share create (token shown once) + status list with revoke.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                                                                          | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-export.spec.ts` (executive JSON milestones-only + counts; engineering JSON renamed title + resolved dependsOnTitles; CSV text/csv + header + row; SVG xml + footer; baseline JSON freezes pre-mutation title with source attribution; anon export 401; share → public 200 → revoke → 404; expiresInDays 0 → 404; garbage token 404; list leaks no token/hash; panel SVG download event filename) | pass   |
| Typecheck 21/21; shared/API/web builds; migration applied                                                                                                                                                                                                                                                                                                                                                     | pass   |

## 4. Honest deferrals

PDF/PNG deferred to Document/Canvas integration (locked decision); shares always view canonical state (no baseline-pinned shares — exports cover the baseline-fidelity gate); public view is JSON-only (no public HTML page/SVG embed); SVG timeline caps at 40 dated rows and shows raw start→end (no computed schedule overlay — pair with 3.9.12 calculate for scheduled dates); CSV is items-only (no multi-section workbook); share tokens are not scoped per-audience.
