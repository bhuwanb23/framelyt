# Stage 3.11.2 — Decision Domain & Data Model (Implementation Plan)

Status: Implemented against §6 of `docs/plans/stage_3.11.md` (subphase 3.11.2). Tracker: `docs/07-development-plan/03-progress-tracker.md` (3.11.2 row after 3.11.1).

## 1. Verdict on the written plan

Sound under hybrid storage. The DECISION entity already existed with a minimal payload; 3.11.2 extends it additively (all new fields optional, legacy rows keep resolving) and adds dedicated tables only for the queryable/history shapes: revisions, reviews, evidence, change requests. DEC-001 human keys sequence per project via max-scan (SQLite single-writer; documented v1 tradeoff).

## 2. Design

- **Payload extension** (`decisionPayloadSchema` in product-brain.ts): + `decisionKey`, `category`, `lifecycleStatus`, `description`, `selectedAlternativeId`, `alternatives[]`, `rationaleSections`, `assumptions[]`, `ownerId`, `reviewerId`, `approvedBy`, `reviewConditions[]` — all optional; `lifecycleStatus` wins over legacy `decisionStatus`, ACCEPTED → APPROVED at DTO read (`toDecisionLifecycleStatus`).
- **Tables** (migration `20261223140000_stage311_decision_domain`): `decision_revisions` (unique decisionId+version), `decision_reviews`, `decision_evidence`, `change_requests` (JSON columns for operations/impact/expectedVersions/targets; service lands in Wave L, table now). Back-relations on Project + ProductEntity.
- **Service** (`apps/api/src/decisions/`): create (member-gated, archived-project 409, DEC sequencing, lifecycleStatus DRAFT, revision v1 + `decision.created` audit), get (evidence count), list (search/status/category/owner filters in-memory over normalized DTOs), update (setOrDelete semantics, `parseEntityPayload` validation, version-checked updateMany with `{increment: 1}`, revision + `decision.updated` audit), history (reconstruction list). Mapper is defensive for legacy payloads (safeParse fallbacks).
- **Pre-existing drift repaired (not caused by this wave):** `projects.requirementSeq` existed in schema + the applied 3.8 migration SQL but was missing from dev.db (migration edited after apply), breaking project creation platform-wide. Re-applied the exact ALTER + backfill from the 3.8 migration via `brag-output/work/req311-fix-seq.mjs`; probe-verified project+decision creation before the E2E rerun.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                          | Result |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `decision-domain.spec.ts` (DEC-001/002 sequencing, alternatives round-trip, legacy ACCEPTED→APPROVED + null key, patch version bump + history [1,2], stale 409, list filters, viewer 200/403/403, outsider 404, anon 401) | pass   |
| Shared/API builds; migration applied; Prisma client regenerated                                                                                                                                                               | pass   |

## 4. Honest deferrals

Evidence endpoints ride the table in Wave H (Wave B ships CRUD for decisions only; `evidenceCount` already reflects the table). Reviews table ships now, review workflow in Wave K governance. Change-request table ships now, service in Wave L. DEC sequencing is max-scan (O(n) per create, fine at register scale; a per-project counter column like requirements' is the upgrade path if needed). Lifecycle transitions are not yet enforced — Wave K adds the guarded state machine; until then `lifecycleStatus` is data, not law.
