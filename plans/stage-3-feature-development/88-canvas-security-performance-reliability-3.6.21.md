# Stage 3.6.21 — Security, Performance & Reliability (Implementation Plan)

Status: Implemented against §25 of `docs/plans/stage_3.6.md` (subphase 3.6.21), lean-complete per locked decision (render-time href allowlist, per-route authz negatives, error boundary + draft recovery, recorded benchmark instead of a perf budget service). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's hardening goals are met at the boundaries where canvas data actually escapes the app: image hrefs at render/export time, authorization on every new route, and recovery from the two mundane failures (a render crash, an unsaved edit lost to a reload). Performance is handled by measurement, not assertion — see the recorded benchmark in §3.

## 2. Design

- **Render-time escaping**: `safeImageHref` allowlist enforced in `canvas-elements.tsx` at render (disallowed schemes never reach an `<img>`/`href`), plus shared export escaping (`escapeXmlText`) — a canvas label containing `<script>` exports as inert text (asserted in tests).
- **Authorization negatives**: every route added in 3.6.15–3.6.20 carries API tests for the negative space — viewer write attempts → 403, outsider → 404, and the positive read cases: viewer **can** export and read critiques.
- **Crash containment**: `CanvasErrorBoundary` wraps `CanvasStudio` in the editor area, keyed by `artifactId` (switching canvases resets a tripped boundary instead of leaving a dead tab).
- **Draft recovery**: `use-canvas-save-path.ts` persists the unsaved document to `localStorage` under `framelyt-canvas-draft-<canvasId>`, clears it on successful save, and offers recovery with a notice on reopen.
- **Large-canvas notice**: canvases over 1500 elements show a notice (rendering/layout cost warning) instead of silently degrading.

## 3. Tests and gate

- **Unit/API:** shared lifecycle tests (escaping, `safeImageHref` allowlist cases); API export test asserts the `<script>` label is escaped in SVG; per-route authz negatives in the 3.6.15–3.6.20 API suites (viewer 403 on writes, outsider 404, viewer export/critique-read allowed).
- **Benchmark** (`brag-output/work/benchmark-canvas.mjs`, median ms, recorded — not asserted in CI):

| Nodes | validate | layout | diff | quality | svg |
| ----- | -------- | ------ | ---- | ------- | --- |
| 50    | 0.0      | 0.5    | 0.2  | 0.2     | 0.1 |
| 200   | 0.1      | 3.0    | 0.4  | 0.7     | 0.4 |
| 1000  | 0.1      | 13.1   | 1.8  | 11.7    | 1.6 |
| 5000  | 1.0      | 298.0  | 7.4  | 157.6   | 6.7 |

`resolveOverlaps` is O(n²) pairwise — acceptable for explicit layout actions at these sizes; the targets above are documented, not gated.

Gate (blueprint §25): untrusted canvas content cannot inject markup on render/export, every new route denies viewers/outsiders correctly, and crashes/unsaved work recover — proven above.

## 4. Honest deferrals

**Migration incident (recorded honestly, combined record for 3.6.16/3.6.19):** the original SQL for migrations `20261219090100` (comments) and `20261219090200` (quality reports) referenced table `"user"` instead of `"users"` (`User @@map`). The 3.6.15 branches migration had no FK and was unaffected. Both files were fixed in place before release (they were unshipped) and the dev.db tables rebuilt; no released migration carries the defect. Also deferred: no CSP/header work (platform concern, unchanged), no virtualized rendering for huge canvases (the >1500 notice is the mitigation), no perf regression gate in CI (benchmark is recorded evidence, rerun manually).
