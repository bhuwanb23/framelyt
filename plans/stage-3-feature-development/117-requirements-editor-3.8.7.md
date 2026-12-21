# Stage 3.8.7 — Requirements Editor (Implementation Plan)

Status: Implemented against §11 of `docs/plans/stage_3.8.md` (subphase 3.8.7). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The editor is a form over the version-checked PATCH, so conflict handling (409 stale), field validation (zod pipe), and revision snapshots (Wave A service) come from the platform instead of new machinery. The seven AI inline actions collapse into one revise surface with an `action` enum — one probe, one shape, one fake marker.

## 2. Design

- **Fields:** title, description, type, lifecycle (transition-validated server-side), priority, scope, parent, rationale, business objective, target user, release target, risk level, verification method, open questions (one per line), criteria exception. Save is `expectedVersion`-checked; the panel resyncs from the server DTO after every save.
- **AI revise** (`POST /requirements/:id/revise-preview {action}`): CLARIFY / MAKE_TESTABLE / GENERATE_CRITERIA / EDGE_CASES / IDENTIFY_ASSUMPTIONS / SPLIT / REWRITE_STORY. Output carries only the fields the action calls for (`revisedTitle/Description`, `criteria`, `splitCandidates`, `assumptions`, `notes`). Apply paths: revised text → PATCH; criteria → appended via PATCH; assumptions → appended to open questions (`Assumption: …` prefix — no dedicated assumption field exists on requirements); splits → bulk-create as SUGGESTED children of the source requirement.
- **UI:** editor panel under the workbench; AI actions row with preview region and per-field-group Apply buttons (nothing applies silently).

## 3. Tests and gate

| Gate                                                                                                                   | Result |
| ---------------------------------------------------------------------------------------------------------------------- | ------ |
| MiMo probe revise (GENERATE_CRITERIA → 9 criteria; CLARIFY → revised description; 1 designed repair round)             | pass   |
| E2E `requirements-capture.spec.ts` (field save → criterion add → AI criteria append → AI clarify apply → split create) | pass   |

## 4. Honest deferrals

No autosave, rich-text description, undo/redo, or keyboard shortcuts (explicit Save button; deferred to 3.8.20 polish). "Merge duplicates" is not an editor action — it belongs to the 3.8.10 detection flow. Assumptions append into open questions rather than ASSUMPTION entities (visible and honest; typed assumption rows can come with Wave C traceability if needed).
