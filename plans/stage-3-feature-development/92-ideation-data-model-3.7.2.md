# Stage 3.7.2 — Ideation Data Model (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.7.md` (subphase 3.7.2). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. Dedicated tables (user-confirmed) beat overloading `ProductEntity`: ideation has its own lifecycle, versioning, and branching that the brain's generic payload cannot express cleanly. One scope note: the migration also creates `ideation_revisions` and `ideation_comments` (owned by 3.7.17/3.7.18 in Wave F) so Wave F needs no second migration — recorded here rather than silently diverged.

## 2. Design

- **Tables** (migration `20261220120000_stage37_ideation_studio`): `ideas`, `concepts`, `idea_branches`, `concept_variants`, `assumptions`, `hypotheses`, `evaluations`, `experiments`, `concept_decisions`, `ideation_revisions`, `ideation_comments`.
- **FKs**: `ideas.projectId → projects` (cascade), `ideas.createdById → users` (set-null), concepts → idea (cascade) and branch (set-null), variants/assumptions/hypotheses/evaluations/experiments/decisions → concept (cascade), experiments → hypothesis (set-null), revisions → idea (set-null subject via kind+id pair, queried directly).
- **Repo conventions kept**: String-typed status fields with `// ENUM` comments (SQLite), cuid ids, `createdAt/updatedAt`, `@@map` snake_case table names, JSON payloads as `Json` columns validated by shared zod schemas, `version` optimistic counter on Idea/Concept/Assumption/Hypothesis/Experiment.
- **Provenance as plain columns**: `concepts.convertedArtifactId` / `canvasArtifactId` are plain strings (the Document/Canvas precedent), not FK relations — conversion provenance must survive artifact edits.

## 3. Tests and gate

| Gate                                                                             | Result                     |
| -------------------------------------------------------------------------------- | -------------------------- |
| `prisma generate` (11 new models validate, incl. back-relations on Project/User) | pass                       |
| `prisma migrate deploy` on canonical `dev.db`                                    | pass (1 migration applied) |
| Playwright webServer boot (applies migrations itself)                            | pass via Wave A spec       |

## 4. Honest deferrals

`assumptions.ideaId` and `ideation_comments` carry no FK (polymorphic/loose links by design, same as brain evidence refs). Denormalized `ideas.workspaceId` duplicates the project's workspace for cheap authz joins, mirroring `ResearchSession`.
