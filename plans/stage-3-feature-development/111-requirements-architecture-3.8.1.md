# Stage 3.8.1 — Requirements Architecture (Implementation Plan)

Status: Implemented against §5 of `docs/plans/stage_3.8.md` (subphase 3.8.1). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, and the platform audit (3.8.1.1) confirmed the blueprint's premise: Product Brain already provides canonical identity (`ProductEntity`), optimistic versioning, field-level change records (`ChangesService`), a relationship engine (`Relationship` rows), and evidence references (`SourceReference` rows). Requirements therefore become a domain written **on top of** those primitives — no parallel identity/versioning system, satisfying the 3.8.1 acceptance gate by construction.

## 2. Design

- **Ownership (3.8.1.2):** the Requirements domain (`apps/api/src/requirements/`) owns lifecycle transitions, hierarchy rules, REQ keys, criteria, quality/duplicate/dependency logic (Waves B–E), and immutable revision snapshots. Product Brain owns entity identity, the `Relationship` engine, `SourceReference` evidence rows, and cross-domain retrieval.
- **Lifecycle placement:** the entity status vocabulary is only `DRAFT | ACTIVE | ARCHIVED`, so the requirement lifecycle (`DRAFT → SUBMITTED → IN_REVIEW → CHANGES_REQUESTED → APPROVED → SUPERSEDED → ARCHIVED`, §3.8.15) lives in the payload as `lifecycle`, with the status column as a denormalized mirror (`APPROVED/SUPERSEDED → ACTIVE`, `ARCHIVED → ARCHIVED`, else `DRAFT`). Generic Brain views stay sensible; Studio reads `lifecycle`.
- **Service contracts (3.8.1.3):** `createRequirement`, `listRequirements`, `getRequirement`, `updateRequirement` (Wave A); `analyze`, `getDependencies`, `getHistory`, `proposeChange` land with their waves (C/E). Every method takes the authenticated user id and resolves project access first (outsider 404, viewer 403 on writes); updates are `expectedVersion`-checked (409 stale).
- **Events (3.8.1.4):** `REQUIREMENT_EVENT` constants in shared (`requirement.created` … `requirement.dependency.changed`), written to `AuditEvent` with `entity = "requirement"`, `entityId` = the requirement id — so domain activity queries by entity id work (the 3.7.19 lesson).
- **Integration contracts (3.8.1.5):** DTOs are plain shared zod schemas; Roadmap/Task stages (3.9+) consume `RequirementDto` + relationship reads without new coupling.

## 3. Tests and gate

| Gate                                                                                          | Result     |
| --------------------------------------------------------------------------------------------- | ---------- |
| Shared contract tests (payload extension backward-compatible)                                 | 74/74 pass |
| E2E `requirements-workspace.spec.ts` (create → REQ-001 → lifecycle save v2 → parent → search) | pass       |
| Spot regression `ideation-integrations.spec.ts` (3.7.16 REQUIREMENT conversion path)          | pass       |
| `turbo run typecheck` (21/21), API build + eslint `src/requirements`                          | green      |

## 4. Honest deferrals

`analyze`/`getDependencies`/`getHistory`/`proposeChange` are contracted in spirit but implemented in Waves C/E where their backing tables/features land. Evidence references are deliberately **not** duplicated into the payload: they live in the existing `SourceReference` rows (Wave C wires the Studio UI to them) because the Product Brain already owns that vocabulary (`verificationStatus`, excerpts) — this deviates from the blueprint sketch's `sourceIds` array in favor of its own §3 rule ("relationship tables rather than unrestricted arrays").
