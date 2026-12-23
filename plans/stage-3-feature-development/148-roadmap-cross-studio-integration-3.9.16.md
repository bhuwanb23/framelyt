# Stage 3.9.16 — Product Brain & Cross-Studio Integration (Implementation Plan)

Status: Implemented against §20 of `docs/plans/stage_3.9.md` (subphase 3.9.16). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. §20's table is mostly already true after 3.9.7 (items link to requirements/goals via Product Brain relationships); the acceptance gate ("items can link to requirements, goals, and decisions") needs DECISION in the RELATES_TO target set, and §20's boundary note asks for stable task contracts without a task execution system — a payload-carried `taskRefs` field is exactly that.

## 2. Design

- **Entity inventory:** `productEntityTypeSchema` has DECISION and OPPORTUNITY but no IDEA type; OPPORTUNITY is the Ideation artifact §20 names. `TARGET_TYPES` (links service): IMPLEMENTS→REQUIREMENT and CONTRIBUTES_TO→GOAL unchanged (strict semantics preserved); RELATES_TO→REQUIREMENT|GOAL|DECISION|OPPORTUNITY. Shared `roadmapLinkTargetSchema.type` enum widened identically; `listLinkTargets` returns all four types so the panel select lists them.
- **taskRefs contract:** `roadmapTaskRefSchema` `{provider: internal|external, externalId (1..200), title?, url?}` in shared core; carried on the item payload (`product-brain.ts` roadmapItemPayloadSchema, ≤50), create input (optional), update input (nullable — null clears, array replaces, absent untouched), and `RoadmapItemDto.taskRefs` (always array, defensive mapper parse mirroring prioritizationOf). Service create/update writes via the existing `setOrDelete` payload pattern — no new table, no sync engine.
- **Panel:** links panel RELATES_TO filter now explicit (4 types); new task-ref editor section (provider select, externalId/title/url inputs, add/remove) persisting through version-checked `updateRoadmapItem` + the workspace `onChanged` reload.

## 3. Tests and gate

| Gate                                                                                                                                                                                                                                                                                                                                                      | Result |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| E2E `roadmap-integration.spec.ts` (DECISION + OPPORTUNITY created via generic entities endpoint; RELATES_TO→DECISION 201, IMPLEMENTS→DECISION 400, RELATES_TO→OPPORTUNITY 201; links list shows both target types; taskRefs create round-trip exact, PATCH set/clear-null, invalid provider 400; panel RELATES_TO link to decision + task-ref add via UI) | pass   |
| Typecheck 21/21; shared/API/web builds                                                                                                                                                                                                                                                                                                                    | pass   |

## 4. Honest deferrals

No live Task Management sync (refs are inert pointers by blueprint design — the task feature lands later and resolves them); taskRefs are not clickable-resolved in-package (url is display text); RELATES_TO to TASK entities is deliberately excluded (would blur the contract boundary); no bulk cross-studio graph view (Document/Canvas rendering stays 3.9.19); TASK-entity items linking via RELATES_TO deferred until the task feature freezes its own link rules.
