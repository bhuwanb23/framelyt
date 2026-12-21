# Stage 3.8.5 — AI Requirements Generation (Implementation Plan)

Status: Implemented against §9 of `docs/plans/stage_3.8.md` (subphase 3.8.5). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Generation modes (idea/concept/research/PRD/diagram/feature text) all reduce to "focus + source text + existing titles", so one structured surface serves every mode; the reliability rules (no invented regulatory obligations or numeric targets, mark inferences) are prompt-enforced with repair rounds rather than schema-weakening.

## 2. Design

- **Endpoint:** `POST /projects/:id/requirements/generate-preview {mode, sourceId?, focus}` → `{requirements[], openQuestions[]}`. Source text loads via the 3.8.4 loaders (FEATURE_TEXT uses focus only); existing requirement titles (≤100) are listed in the prompt as do-not-repeat.
- **Output shape:** per requirement — title, description, `reqType`, `priority`, `rationale`, `acceptanceCriteria[]` (format+text drafts), `assumptions[]`. Apply reuses the bulk-create endpoint: criteria become payload criteria (ids assigned server-side), assumptions become `Assumption:` open questions, origin stamped `SUGGESTED`.
- **Deviation from plan:** generation is source-driven, not ContextService-driven. The explicit source (concept/research/PRD/diagram text) is the evidence the blueprint asks for (§3.8.5 "Retrieve… Read… Analyze…"); fuzzy brain retrieval added noise in 3.7 probes and is unnecessary when the user picks the source.

## 3. Tests and gate

| Gate                                                                                                          | Result                     |
| ------------------------------------------------------------------------------------------------------------- | -------------------------- |
| MiMo probe (FEATURE_TEXT "MVP appointment booking"): 12 coherent requirements with criteria, 6 open questions | pass (220s incl. cold gen) |
| E2E `requirements-capture.spec.ts` (preview → apply → REQ-003 with 2 criteria)                                | pass                       |

## 4. Honest deferrals

No ContextService retrieval blend (see design deviation). Generation is one-shot preview (no conversational refinement loop — the editor's revise actions cover iteration). Title-exact dedupe only; near-duplicate titles rely on 3.8.10 detection after creation.
