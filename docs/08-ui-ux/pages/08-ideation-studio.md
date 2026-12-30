# 08 — Ideation Studio (IDE section "Ideation")

_Source: `components/ide/ideation/*`_

## Purpose

Capture raw ideas, clarify them with AI, branch into concepts,
evaluate and validate concepts against criteria, and promote winners
into the Product Brain / canvas / requirements flow.

## Layout zones

- **Navigator** (left): "Capture idea" form — title, raw description,
  problem area, target audience, constraints; idea list below.
- **Workbench**: selected-idea header, constraints list, saved
  clarifications, **Clarify with AI** (generated questions preview →
  editable answers → save), assumptions preview.

## Component inventory (`components/ide/ideation/`)

| File                              | Role                                                    |
| --------------------------------- | ------------------------------------------------------- |
| `ideation-workspace.tsx`          | Navigator + workbench shell                             |
| `ideation-concepts-panel.tsx`     | Concepts generated from an idea                         |
| `ideation-branch-panel.tsx`       | Branches and variants of an idea/concept                |
| `ideation-evaluate-panel.tsx`     | Concept evaluation (criteria scoring)                   |
| `ideation-validation-panel.tsx`   | Validation runs/results                                 |
| `ideation-history-panel.tsx`      | History, linked decisions, collaboration trail          |
| `ideation-integrations-panel.tsx` | Convert to canvas / evidence links / downstream capture |

## Interactions & data

- Client: `lib/api/ideation.ts`.
- Clarify flow: AI proposes questions → user answers → clarifications
  - assumptions persist on the idea.
- Concepts branch independently; evaluation scores roll up to a
  recommendation; history panel links decisions back to the idea.

## States

- No idea selected: navigator-only with capture emphasis.
- AI clarification pending/failed states are per-panel (workbench
  stays readable).

## Redesign direction

- Treat ideation as a funnel visualization: Idea → Clarified →
  Concepts → Evaluated → Validated as a stepper header; concept cards
  with evaluation sparklines. Branch tree should render as an actual
  tree/graph, not a list.
- Keep the two-column navigator/workbench grammar shared with
  Research/Requirements for learnability.

## As built — studios wave (2026-12-30)

- **Funnel strip (new):** Capture → Clarify → Concepts → Evaluate →
  Validate chips above navigator/workbench; current stage highlighted,
  completed stages tinted, counts shown only where the workspace already
  has them (ideas, saved clarifications, concepts) — Evaluate/Validate
  chips carry no invented numbers.
- Navigator (form + idea list) and workbench (clarify preview card)
  tokenized to panels; selected idea uses secondary-container.
- All 6 sub-panels (concepts/evaluate/branch/validation/integrations/
  history): palette classes tokenized (primary actions, error alerts).
- Verified by `tests/e2e/studios-redesign.spec.ts` + ideation-*
  regressions; screenshots `brag-output/work/studio-ideation-*.png`.
