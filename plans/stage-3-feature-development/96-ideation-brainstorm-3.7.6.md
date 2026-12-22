# Stage 3.7.6 — Brainstorm Alternatives (Implementation Plan)

Status: Implemented against §10 of `docs/plans/stage_3.7.md` (subphase 3.7.6). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the diversity rule enforced server-side rather than trusted to the prompt: the model is told not to repeat existing concept titles, and the apply path dedupes again by normalized title (against stored concepts and within the batch). Duplicates are reported (`skippedTitles`), never silently dropped.

## 2. Design

- **API**: `POST /ideas/:id/brainstorm-preview` `{focus?, count 1–6}` → `{concepts: ConceptDraft[]}`; `POST /ideas/:id/concepts/bulk` `{branchId?, drafts[1..6]}` → `{created, skippedTitles}` with one audit row per created concept (`concept.generated`, `source: "bulk"`).
- **Prompt**: idea fields + answered clarifications + existing titles ("do NOT repeat") + exact count; shape block demands genuinely distinct concepts (audience/wedge/business shape), arrays-for-arrays, strings <400 chars; `maxTokens` 5000.
- **UI**: preview list with per-concept checkboxes (all selected by default) → "Create selected concepts" applies only the checked drafts.

## 3. Tests and gate

| Gate                                                                                                                       | Result      |
| -------------------------------------------------------------------------------------------------------------------------- | ----------- |
| E2E `ideation-concepts.spec.ts` (preview → create 2 → API list asserts)                                                    | pass (fake) |
| MiMo API probe: brainstorm ×2 (3 distinct concepts each, 20–46s), bulk-create 3, re-apply dedupes to 0 created / 3 skipped | pass        |

## 4. Honest deferrals

Dedupe is title-based (normalized), not semantic — two differently-titled near-identical concepts can both land; Challenge Mode (3.7.9) is where overlap gets called out to a human. No streaming partial concepts.
