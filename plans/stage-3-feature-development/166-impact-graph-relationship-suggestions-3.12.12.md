# 166 — AI Relationship Suggestions (Stage 3.12.12)

Follows doc 165. Spec source: `docs/plans/stage_3.12.md` section 17.

## Backend (`GET /projects/:id/graph/suggestions`, `POST .../suggestions/accept|reject`)

Missing-link discovery — deterministic rules first, fake-provider narration second, never auto-applied:

- `graph-suggestions.ts` is a pure rule engine over the capped project projection. Four rules, ordered by kind then score then ids:
  - `UNLINKED_TASK_REQUIREMENT` — tasks with no `IMPLEMENTS` edge, matched to the best title-token-overlap requirement.
  - `MILESTONE_WITHOUT_TASKS` — milestones with no incident task edge.
  - `REQUIREMENT_WITHOUT_EVIDENCE` — requirements with `evidenceCount = 0`.
  - `STALE_LINK` — edges whose `verificationStatus` is `STALE` (review prompts; key `STALE_LINK:<edgeId>`).
- Each suggestion carries a stable `key`, confidence (0–1), and evidence refs. Narration is best-effort via the ai-core `RELATIONSHIP_SUGGESTION_REQUEST` marker (the fake provider only phrases existing suggestions — it never invents new ones); narration failure degrades to `null`, never to no suggestions.
- Accept writes **only** through `RelationshipsService.createRelationship`, so its rules, duplicate, cycle, and archived-entity guards all apply. Suggestions are recomputed on every call: accepting an already-applied key re-derives a 404. `STALE_LINK` accept is an acknowledgement (`ACKNOWLEDGED`, no write). Reject is stateless (`DISMISSED`, no write). Outsider access 404s like every other graph endpoint.

## UI (Suggestions section inside the Analyze panel)

- The Analyze panel gains a "Relationship suggestions" section listing each proposal with kind, confidence, evidence, and narration when present.
- **Accept** posts the key, then reloads the projection and the suggestion list — the new edge appears on the canvas. **Dismiss** posts reject and removes the row locally.

## Verification

- Unit (`graph-contracts.test.ts`, 45 tests total): every rule fires on seeded gaps, dedupe by key, a healthy graph yields `[]`, narration merges onto the matching suggestion, accept writes exactly once through a fake `RelationshipsService`, and `STALE_LINK` accept writes nothing. Green.
- API `Subphase 3.12.12` (`main.test.ts`): the fixture brain yields exactly 5 suggestions (2× `UNLINKED_TASK_REQUIREMENT`, 1× `MILESTONE_WITHOUT_TASKS` via title tie-break, 1× `REQUIREMENT_WITHOUT_EVIDENCE`, 1× `STALE_LINK:<edgeId>`) with string narration; dismiss writes nothing; accepting the task→requirement link returns `CREATED` and the relationship count rises by one, re-accepting the same key 404s; `STALE_LINK` accept returns `ACKNOWLEDGED` with no write; outsider GET/accept and bogus keys 404. Green.
- E2E (`impact-graph.spec.ts` tail): Analyze mode shows exactly 1 suggestion (`REQUIREMENT_WITHOUT_EVIDENCE` — the decision candidate is excluded because `req→decision SUPPORTED_BY` already exists); accepting it clears the list and the canvas gains the fourth edge. Green on rerun (2.9m): the first cold run hit a 600s test timeout stuck on a pre-3.12.10 node click during initial layout; the traced rerun passed the full accumulated journey including this tail.
