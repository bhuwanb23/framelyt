# Stage 3.9.4 — Roadmap Creation & Templates (Implementation Plan)

Status: Implemented against §8 of `docs/plans/stage_3.9.md` (subphase 3.9.4). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Every creation path in §8 is deterministic scaffolding over the Wave A primitives — templates are data (item lists with parent indexes), not a second modeling system — so "create and customize a roadmap without AI assistance" (the acceptance gate) holds by construction: built-in templates, from-requirements grouping, duplicate, and import all run through the same member-checked, version-revisioned create services as manual entry.

## 2. Design

- **Built-in templates** (9 keys from §8): `NOW_NEXT_LATER`, `QUARTERLY`, `MVP`, `RELEASE`, `GOAL_BASED`, `FEATURE`, `TECHNOLOGY`, `EXPERIMENT`, `PRODUCT_LAUNCH` — server-side definition constants (`roadmaps-templates.ts`); apply creates the roadmap, stamps `templateKey` on its payload, then creates items in order resolving `parentIndex` to created ids.
- **Custom templates:** `roadmap_templates` table (Wave B migration) + create/list endpoints; definition shape shared with built-ins (`roadmapTemplateDefinitionSchema`). Apply input refines to exactly one of `templateKey`/`templateId`.
- **Create from approved requirements:** filters the project baseline to APPROVED (or explicit ids), groups into one initiative (`SINGLE`) or one per reqType (`REQTYPE`), one FEATURE per requirement (priority mapped MUST→900/SHOULD→600/COULD→300/WONT→100), linked feature→requirement via `IMPLEMENTS` relationships. Zero approved candidates → 400 with guidance (no empty-shell roadmaps pretending to be baseline-driven).
- **Duplicate:** copies roadmap + items in creation order with parent remapping, then DEPENDS_ON edges among copied items. **Import:** JSON items (≤200) with `parentTitle` resolution against existing + earlier batch titles; unknown parent → 400 before any partial write of that item (earlier batch items persist — import is sequential, reported honestly in the response count).

## 3. Tests and gate

| Gate                                                                                     | Result                             |
| ---------------------------------------------------------------------------------------- | ---------------------------------- |
| MiMo probe `req39-waveb-probe.mjs` (template/from-requirements/duplicate/import asserts) | pass (19/19 with AI checks)        |
| E2E `roadmap-creation.spec.ts` (UI template + from-baseline paths)                       | pass                               |
| Acceptance gate: create/customize without AI                                             | pass (all paths above are AI-free) |

## 4. Honest deferrals

No CSV import (JSON only this wave — CSV column mapping is a Wave F export-side concern); custom templates are project-scoped (no cross-project library); duplicate does not copy capacity allocations (Wave E owns allocations and they reference item ids by design).
