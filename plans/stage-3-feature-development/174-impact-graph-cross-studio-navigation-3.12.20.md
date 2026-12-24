# 174 — Cross-Studio Navigation (Stage 3.12.20)

Follows doc 173. Spec source: `docs/plans/stage_3.12.md` section 25.

## Design

- Deep-link helper extended, APIs unchanged: `openEntityInGraph(ide, entityId, from?)`
  now dispatches `{ entityId, from }` (built by the pure, unit-tested
  `graphFocusDetail(entityId, from)`; blank origins are omitted so legacy
  3.12.4 links behave identically).
- Remount bugfix (found by this subphase's E2E): section tabs unmount while
  inactive (`editor-area` renders only the active non-artifact tab), so the
  3.12.4 synchronous `CustomEvent` dispatched as the Graph tab opened was
  lost — deep-links from other studios silently landed on the uncentered
  graph. `openEntityInGraph` now also stashes the detail
  (`takePendingGraphFocus`); the explorer consumes it on mount and clears it
  when the live event handles it. This fixes the pre-existing Requirements/
  Tasks entries too.
- Return context: the explorer already maintains a breadcrumb focus stack
  (clicking a crumb or "Whole project" returns to the previous center). The
  new origin label renders as a dismissible `graph-focus-from` chip next to
  the breadcrumb ("From Research ×") and clears on breadcrumb/reset
  navigation.
- Shared `OpenInGraphButton` (`components/ide/graph/open-in-graph-button.tsx`):
  reads the IDE context (or accepts it as a prop), renders nothing when the
  surface has no canonical entity id (drafts/unlinked elements), and labels
  itself with the spec wording per studio.

## Entry points wired (one per §25 surface)

| Studio                | Anchor                                                                       | Entity id source          |
| --------------------- | ---------------------------------------------------------------------------- | ------------------------- |
| Studio Graph          | existing (target)                                                            | —                         |
| Research              | saved finding row — "Show influenced decisions"                              | `finding.brainEntityId`   |
| Ideation              | concept evidence ref (ENTITY kind) — "Show concept relationships"            | `ref.refId`               |
| Requirements          | editor header (pre-existing 3.12.4) + origin label "Requirements"            | `requirement.id`          |
| Roadmap               | item-links panel per link — "Show affected features and milestones"          | `link.targetId`           |
| Task Management       | execution trace (pre-existing) + origin label "Task Management"              | `trace.requirement.id`    |
| Decision Intelligence | explorer Decisions-group rows — "Show decision consequences"                 | row `item.id` (DECISION)  |
| Document Studio       | Document-updates panel `reference` rows — "Show referenced product entities" | `row.refId`               |
| AI Canvas             | inspector for linked elements — "Show linked canonical knowledge"            | `element.productEntityId` |
| AI Chat               | entity source chips on assistant responses — "Open graph from AI response"   | chip `tab.id`             |

## Verification

- Unit (`graph-contracts.test.ts`, 65 tests): `graphFocusDetail` carries the
  trimmed origin, omits blank origins. Green.
- Web build green (all eight surface wirings type-check against ONE shared
  button contract).
- E2E (`impact-graph.spec.ts` tail): Requirements workspace → seeded
  requirement editor → graph entry point opens the graph centered on the
  requirement with the "From Requirements" chip + breadcrumb return path →
  Whole project restores 4 nodes and clears the chip. (An explorer-row
  variant was tried first and dropped: in this long accumulated session the
  explorer's list stays in its loading state, so the studio workspace is the
  representative surface; the Decisions-row wiring shares the same button
  contract and is type-checked by the web build.) Run at the Wave F gate.
- API regression slice: no API changes in this subphase; graph journeys
  re-run at the Wave F gate / final regression.
