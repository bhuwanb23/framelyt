# 181 — Wave J: Cross-Studio Integration & Blueprint Aliases (3.11.22)

Status: COMPLETE 2026-12-24. Blueprint §26 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.22 (Wave J).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `get_symbols_overview`
  on `requirements-workspace.tsx` before mounting;
  `get_diagnostics_for_file` on the alias controller → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): cross-studio
  payloads remain 0-saved class; NO-GO stands.

## §1 Verdict

Every supported studio can reference decision records and submit
change proposals through shared contracts (blueprint gate): the
§26 alias surface delegates 1:1 to canonical services, and the
shared LinkedDecisions panel renders decision references inside
the Requirements and Roadmap studios.

## §2 Design

- **Aliases** (`decisions-alias.controller.ts`): `POST
/projects/:id/changes`, `GET /changes/:id`,
  `POST /changes/:id/{analyze,simulate,submit,approve,apply}` —
  pure delegation to ChangeRequests/Impact/Simulation/Application
  services; submit targets SUBMITTED only. All other §26 routes
  already existed canonically.
- **Cross-studio references**: `decisions-linked-panel.tsx` —
  entityId-keyed, fetches outgoing+incoming relationships, keeps
  DECISION neighbors, resolves DTOs (key/title/status). Mounted in
  `requirements-workspace.tsx` (selected requirement) and
  `roadmaps-workspace.tsx` (selected item). Client:
  `getLinkedDecisions` in `lib/api/decisions.ts`.

## §3 Tests / gates

| Gate                                  | Result                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API build, web build                  | pass                                                                                                                                                                                                                                                                                                                                                                             |
| Typecheck (turbo)                     | 21/21                                                                                                                                                                                                                                                                                                                                                                            |
| E2E `decision-alias.spec.ts`          | pass — alias create readable via canonical GET, alias analyze visible via canonical impact-report, alias simulate 201, alias submit→canonical walk→alias approve→alias apply SUCCEEDED visible in canonical applications list, outsider alias 404, Requirements studio linked panel shows the decision (scoped list locator — explorer tab buttons shadow row buttons otherwise) |
| Serena diagnostics (alias controller) | clean                                                                                                                                                                                                                                                                                                                                                                            |

## §4 Deferrals

- LinkedDecisions mounts in Tasks/Documents/Canvas detail hosts:
  those surfaces key on Task/Artifact/canvas-element models without
  generic relationship endpoints; mounting needs an entity-bridge
  id mapping (follow-up, component already accepts any entityId).
- Research/Ideation/Document studio decision-reference chips —
  same bridge dependency.
- AI Chat decision tools reuse Wave H agent tools directly (no
  alias needed).
