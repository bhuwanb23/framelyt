# Stage 3.9.14 — Roadmap Risk Intelligence (Implementation Plan)

Status: Implemented against §18 of `docs/plans/stage_3.9.md` (subphase 3.9.14). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §18's rules (bottleneck on transitive downstream, schedule conflicts, capacity overload, unestimated/unclear/unjustified/ownerless/external-blocker/hypothetical signals) are all deterministic functions of data the studio already computes, so detection is a pure engine over the graph + schedule + capacity rows + requirement links, with a thin persistence layer keyed by stable risk keys.

## 2. Design

- **Storage:** `roadmap_risks` table (migration `20261221161000`): roadmapId FK cascade, projectId FK, riskKey, category, severity, title, message, evidenceJson `{itemIds, requirementIds}`, mitigation (nullable), ownerId (nullable), status (OPEN|ACKNOWLEDGED|MITIGATED|ACCEPTED), occurrenceCount, firstSeenAt/lastSeenAt. Unique `(roadmapId, riskKey)`.
- **Pure engine** (`roadmaps-risk-engine.ts`, `computeRisks`): 9 categories — DEPENDENCY_BOTTLENECK (transitive downstream ≥3; HIGH when unestimated or BLOCKED), CAPACITY_OVERLOAD (per over-allocated user+period row, HIGH at >2× availability; plus schedule-feasibility warnings keyed by parsed week), UNESTIMATED_WORK (skip COMPLETED/CANCELLED; HIGH priority≥500, MEDIUM IN_PROGRESS), UNCLEAR_REQUIREMENT (linked req lifecycle≠APPROVED or missing description; HIGH when a linking item is IN_PROGRESS/BLOCKED), UNJUSTIFIED_SCOPE (proposed FEATURE/DELIVERABLE with zero requirement links), SCHEDULE_CONFLICT (per engine conflict; HIGH milestone/committed, MEDIUM cycle), MISSING_OWNERSHIP (ownerless PLANNED/IN_PROGRESS/BLOCKED), EXTERNAL_BLOCKER (ownerless prerequisite with dependents), UNVALIDATED_ASSUMPTION (roadmap payload `hypothetical === true`). Deterministic mitigation template per category.
- **Detect** (`POST roadmaps/:id/risks/detect`, member): loads items/edges/requirement links, runs the 3.9.12 schedule engine (startDate fallback = earliest item startDate, else today) + optional capacity-plan feasibility/over-allocation, then upserts each detected risk — existing rows keep review status/owner, refresh severity/title/message/evidence/mitigation, bump `lastSeenAt` and `occurrenceCount`; audit `roadmap.risk.detected`. Risks no longer detected keep their lastSeenAt as history (never deleted).
- **Review:** `GET roadmaps/:id/risks` (severity order HIGH→LOW, then lastSeen desc), `PATCH roadmaps/:id/risks/:riskId` (member; status/ownerId/mitigation, null clears; audit `roadmap.risk.updated`).

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                  | Result |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-risk.spec.ts` (Auth-integration bottleneck HIGH w/ evidence ≥4 items, UNESTIMATED MEDIUM, MISSING_OWNERSHIP, UNCLEAR_REQUIREMENT w/ evidence ids, CAPACITY_OVERLOAD:user-9 HIGH; detect #2 same id + occurrenceCount 2; PATCH ACKNOWLEDGED/owner/mitigation persists on GET; anon 401; UI panel detect shows bottleneck) | pass   |
| Typecheck 21/21; shared/API/web builds; migration applied                                                                                                                                                                                                                                                                             | pass   |

## 4. Honest deferrals

Stale-link risk category lands with the living-roadmap impact service (3.9.17) — requirement edits after linking are not yet a risk signal; capacity overload uses plan entry aggregates (no per-user calendar netting, matches 3.9.11 semantics); risk assignment is a free-text user id (no user-picker endpoint); no risk trend/history view (occurrenceCount + first/lastSeen only); mitigations are templates + manual override, no AI-generated mitigation text.
