# 11 — Strategy (IDE section "Strategy") — GAP

_Source: section dispatch in `editor/editor-area.tsx` (no workspace component)_

## Purpose (intended)

The strategy surface: product strategy documents, roadmapping inputs,
and strategy entities. **Today it does not exist as a page.**

## Current behaviour

- Clicking "Strategy" in FEATURES opens a `section:Strategy` tab that
  renders placeholder copy ("This section arrives with its own feature
  phase…") — the shell proves layout/tabs/navigation only.
- Strategy content is reachable sideways: explorer "Strategy" group
  items open as generic artifact editors or read-only entity
  previews, and strategy-type entities can be created from
  Overview → Product Brain (doc 06).

## What the redesign must define

| Decision         | Options                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| Page composition | Dedicated `StrategyWorkspace` (like Requirements/Decisions) vs. curated document collection view |
| Source of truth  | Strategy entities + documents tagged strategy vs. a new STRATEGY artifact type                   |
| Key widgets      | Narrative doc (primary), linked roadmap/OKR-style goals, decision log excerpt, evidence panel    |

## Recommendation

Build `StrategyWorkspace` with the house two-column grammar
(navigator: strategy docs/entities list; workbench: document editor
embedded + linked goals/decisions rail), mirroring Decisions Studio
(doc 15). Until then, the section tab should show a designed
empty state (what Strategy will hold + links to explorer Strategy
group and Overview Product Brain) instead of placeholder text.
