# 169 — Change detection scan, review queue, AI classification (3.11.13 Wave A2)

Status: Completed. Blueprint: `docs/plans/stage_3.11.md` §17 (3.11.13). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.13 A2 row).
MCP evidence: Serena `find_symbol` (`loadDecisionRow`, `updateDecision`, `snapshotOf` via mappers) before edits; `get_diagnostics_for_file` on the new service clean. Headroom: snapshot-JSON class already proven noop (plan 168) — not re-attempted; bounded log slices used (`req3112-a2-*`).

## 1. Verdict

✅ GO. Detection gate met: seeded cosmetic edit produces no detection; material title edit queues exactly one MATERIAL/SCOPE detection.

## 2. Design

- Migration `20261224090000_stage31113_change_detections`: `change_detections` table (entity/from/to versions, materiality, category, JSON columns for field changes/delta/reasons/AI suggestion, status OPEN default, unique `(entityId, fromVersion, toVersion)` for idempotent rescans).
- `DecisionsDetectionService` (`apps/api/src/decisions/decisions-detection.service.ts`):
  - `scan`: per project DECISION, diffs consecutive `DecisionRevision` pairs with the Wave A1 engine; COSMETIC skipped; upsert-skip on the unique key (rescan `created=0`). Effective-snapshot unwrap: lifts `payload` fields, drops volatile `version` (recorded snapshots are `{title, version, payload}` — without unwrapping, every pair diffs).
  - `list/get`, `confirm` (optional reviewer materiality/category override → CONFIRMED), `dismiss` (reason appended → DISMISSED).
  - `classifyAi`: bounded-repair `runStructured` copy, marker `DECISION_CLASSIFY_JSON_REQUEST` last in prompt; suggestion persisted to `aiClassificationJson` only — deterministic verdict/status untouched.
- Routes: `POST /projects/:id/change-detections/scan`, `GET /projects/:id/change-detections?status=`, `GET /change-detections/:id`, `POST /change-detections/:id/{confirm,dismiss,ai-classify}`.
- ai-core fake branch echoes the deterministic verdict (`Deterministic verdict: …` parse) with a test note.
- Web: `decisions-detection-panel.tsx` (Scan button, queue rows with Confirm/Dismiss/AI classify) mounted in the Decisions workspace; client fns in `lib/api/decisions.ts`.

## 3. Tests / gate

| Gate                                                            | Result                                                                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| MiMo probe (`req3112-a2-probe.mjs`, real Ollama `mimo-v2.6:9b`) | 13/13 — scan MATERIAL, cosmetic skipped, rescan 0, AI suggestion valid, verdict unchanged, confirm works |
| E2E `decision-detection.spec.ts`                                | pass — incl. viewer scan 403, outsider list 404, dismiss flow, panel UI                                  |
| First-run catch                                                 | E2E exposed version-churn false positive (created=2); fixed by effective-snapshot unwrap; rerun green    |
| Typecheck                                                       | 21/21                                                                                                    |
| Serena diagnostics (new service)                                | clean                                                                                                    |

## 4. Deferrals

- Relationship-delta detection from historical link sets (links aren't revisioned; current-state delta lands with impact analysis, Wave B).
- Event-driven auto-scan on every revision write (manual scan endpoint ships now; hook can be added once queue volume is known).
