# Stage 3.11.1 — Decision Intelligence Architecture (Implementation Plan)

Status: Implemented against §5 of `docs/plans/stage_3.11.md` (subphase 3.11.1). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.1 row after 3.10.24).

## 1. Verdict on the written plan

Sound with the locked hybrid-storage decision (one-plan waves + hybrid, user-confirmed at planning). The audit confirms the blueprint's §5.5 integration rule is not aspirational — every needed substrate already exists and is reused rather than duplicated: ProductEntity DECISION rows with a strict payload schema, the 9-type Relationship engine, requirements lifecycle + approvals (3.8), roadmap lifecycle/baselines/approvals (3.9.18), audit events, revision tables, and the AI preview→apply pattern. Domain ownership freezes as: Decision domain owns decision records, alternatives, rationale, lifecycle, reviews, evidence; Change domain owns change requests, proposed operations, classifications, impact assessments, application records; existing services keep owning their canonical entities.

## 2. Design

- **Audit findings:** DECISION payload today is `{question, choice, rationale?, decisionStatus?: PROPOSED|ACCEPTED|REJECTED|SUPERSEDED}` (product-brain.ts:113-120) — the blueprint lifecycle (DRAFT/PROPOSED/IN_REVIEW/APPROVED/REJECTED/SUPERSEDED/ARCHIVED) is a superset; legacy ACCEPTED normalizes to APPROVED at read time, no data migration needed. Relationship types include SUPERSEDES/REFERENCES/IMPLEMENTS/SUPPORTED_BY; blueprint SUPPORTS/EXCLUDES/AFFECTS/CONSTRAINS mapping is deferred to Wave J. No dedicated decisions service exists (generic entity CRUD only) — Wave B builds it.
- **Contracts frozen (this wave):** `packages/shared/src/decisions/core.ts` — lifecycle enum + `toDecisionLifecycleStatus` normalizer, `DECISION_LIFECYCLE_TRANSITIONS`, category enum, DEC-key shape, alternative dimensions + score provenance (MEASURED/USER_ESTIMATE/AI_ASSUMPTION), structured rationale sections, `DecisionDto`, create/update/transition/list inputs, review + evidence DTOs/inputs. `decisions/changes.ts` — change-request lifecycle + transitions, CHG key, operation/impact-assessment shapes, DTO + inputs. `decisions/events.ts` — `decision.*` / `change.*` audit action consts. Barrel `packages/shared/src/decisions.ts` + root index export.
- **Naming:** create/update inputs are `*DecisionRecord*` because ideation already owns root `CreateDecisionInput` (TS2308 collision found at build; renamed at source, not aliased).
- **Tooling (Wave 0 outcome):** Serena and Headroom namespaces remain unreachable in-agent (discovery-checked Dec 23); fallback protocol active — outline-first bounded reads, `rg -l` before `rg -n`, detached logs under `brag-output/work/req311-*`, symbols-overview substituted by export outlines. Re-checked once per wave.

## 3. Tests and gate

| Gate                                                                                                                     | Result |
| ------------------------------------------------------------------------------------------------------------------------ | ------ |
| Shared build (after collision rename)                                                                                    | pass   |
| Shared units `decisions.test.ts` (normalize legacy statuses, transition freeze, strict input validation) — suite 74 → 77 | pass   |

## 4. Honest deferrals

Contracts only — no runtime behavior, DB tables, or UI in this wave (Waves B–L). `DecisionService` interface from §5.3 is expressed as DTO/input/event contracts; the concrete service lands in Wave B mirroring the roadmaps module. Relationship-type mapping for SUPPORTS/EXCLUDES/AFFECTS/CONSTRAINS is decided in Wave J against live link usage. Event-bus delivery does not exist platform-wide; services write audit events under the frozen names (same as roadmap/task domains).
