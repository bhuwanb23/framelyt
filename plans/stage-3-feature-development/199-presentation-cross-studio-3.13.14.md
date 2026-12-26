# 199 — Wave 3.13.14: Cross-Studio Presentation Generation

Status: COMPLETE 2026-12-26. Blueprint §18 (stage_3.13.md).
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.13.14.

## MCP evidence (this wave)

- Serena (`user-serena`): diagnostics clean `{}` on source
  service and workspace.
- Headroom: not needed (small structured payloads).
- RTK: `rtk vitest run` collapsed output (shared PASS 50, API
  PASS 22); detached logs `brag-output/work/req3132-w14*.log`.

## §1 Verdict

Presentations now generate directly from other studios: research,
ideation, requirements, roadmap, tasks, decisions, and the impact
graph each assemble a bounded, anchor-first context set that feeds
the existing narrative pipeline. Wrong-kind and cross-project
anchors are 404s; every generated slide stays editable and cites
only real same-project entities.

## §2 Design

- Shared `presentations/source.ts`: `presentationSourceKindSchema`
  (7 kinds), `SOURCE_KIND_ENTITY_TYPES` mapping (GRAPH excludes
  PRESENTATION/SLIDE by construction), per-kind default goals,
  strict input/result schemas. Additive deck payload
  `sourceKind`/`sourceAnchorId`.
- Narrative input gains generic `entityIds` (max 30, any type
  except PRESENTATION/SLIDE); `assembleContext` accepts untyped
  ids while keeping strict type checks for the typed lists — so
  cross-studio generation reuses the exact grounding validator.
- `PresentationsSourceService`: anchor validation (404 on
  wrong-kind/cross-project), anchor-first context assembly;
  ROADMAP anchors pull their `ROADMAP_ITEM`s; GRAPH anchors pull
  relationship neighbours. **TASKS special case:** Execution
  Studio tasks live in the dedicated `Task` table, not
  product_entities — the builder cites tasks' source-linked
  product entities and carries a task digest
  (`"title" [STATUS]; …`) inside the narrative goal, so task
  titles ground the outline without fake citations.
- Route `POST /projects/:id/presentations/from-source` → deck +
  outline + `contextEntityIds`. Web: Source studio select +
  optional anchor-id input + Generate button, landing in the
  shared outline review panel. No ai-core change (the outline
  fake already cites prompt entity lines).

## §3 Gates

| Gate                                           | Result                                                                                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units `presentations.test.ts`           | PASS 50/50 (2 source fixtures: kind mapping completeness, strict input + generic `entityIds`)                                                                          |
| API units (`src/presentations`)                | PASS 22/22                                                                                                                                                             |
| Typecheck (turbo)                              | 21/21                                                                                                                                                                  |
| E2E `presentation-cross-studio.spec.ts`        | PASS (REQUIREMENTS anchor grounds + titles deck; ROADMAP anchor pulls items; TASKS digest + linked requirement cited; wrong-kind/unknown 404, bogus kind 400; UI flow) |
| E2E `presentation-narrative.spec.ts`           | PASS (regression after `assembleContext` widening)                                                                                                                     |
| Serena diagnostics (source service, workspace) | Clean `{}`                                                                                                                                                             |

## §4 Deferrals

- Product Analytics source: Stage 3.14 (module does not exist yet).
- Per-studio entity pickers in the source UI (today: optional
  anchor-id paste; kind-wide generation needs no id): advanced
  UX (3.13.22).
- A failed outline after deck creation leaves an empty DRAFT
  deck (narrative API is deck-scoped by design); deletable via
  normal deck lifecycle.
