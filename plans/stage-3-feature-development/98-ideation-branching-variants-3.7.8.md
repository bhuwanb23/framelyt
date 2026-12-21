# Stage 3.7.8 — Branching & Variants (Implementation Plan)

Status: Implemented against §12 of `docs/plans/stage_3.7.md` (subphase 3.7.8) — the stage's signature capability alongside Challenge Mode. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Branching answers "what if we aimed this at a different audience/wedge?" without forking the idea itself; variants answer "same concept, different positioning?" Promotion is copy-forward into a real concept — the parent is never overwritten, and a promoted variant stamps `promotedConceptId` so the lineage stays auditable.

## 2. Design

- **Branches** (`IdeaBranch`): create/list under an idea, PATCH title/summary/status (`ACTIVE|MERGED|ARCHIVED`); concepts optionally belong to a branch (`branchId` validated at create/bulk time → 400 on foreign branch).
- **Variants** (`ConceptVariant`): create/list under a concept; `POST /variants/:id/promote` creates a new concept inheriting problem/users/value-prop/risks/questions from the parent, taking title/solution/differentiation from the variant, in the parent's branch; variant becomes `PROMOTED` (re-promote → 400).
- **UI**: branch list + create/archive; per-concept variant lists (load on demand) with Promote; variant create form scoped by concept select.

## 3. Tests and gate

| Gate                                                                                     | Result      |
| ---------------------------------------------------------------------------------------- | ----------- |
| E2E `ideation-evaluate.spec.ts` (branch create, variant create + promote → concept list) | pass (fake) |

## 4. Honest deferrals

No branch-scoped concept filtering UI yet (the `branchId` is stamped; a filter arrives with no new API — `GET /ideas/:id/concepts` stays unfiltered). No merge operation: `MERGED` status exists for the Wave F decision flow to use. Variant edits after creation are not supported (create/promote/archive suffice at this fidelity).

> Bug found & fixed this wave: Prisma `Json` columns returned as JSON strings double-encoded when re-stringified (`JSON.parse(JSON.stringify(...))` on a string). `asArray` normalizers now guard override/priorities/promote paths.
