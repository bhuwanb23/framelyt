# Stage 3.9.1 — Roadmap Architecture: Domain and Integration Contracts (Implementation Plan)

Status: Implemented against §5 of `docs/plans/stage_3.9.md` (subphase 3.9.1). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint's boundary split maps exactly onto the hybrid storage confirmed for this stage: the Roadmap Domain owns structures, planning items, milestones, releases, scheduling inputs, capacity assumptions and scenario definitions; the Product Brain keeps owning cross-domain entity identity and relationships (same split as 3.8). The audit found the platform already 80% shaped for this: the IDE explorer anticipates `ROADMAP` artifacts plus milestone entities, the left sidebar already carries a Roadmaps entry, and `MILESTONE`/`FEATURE`/`GOAL` entity types with strict payloads already exist — so the domain extends the payload union instead of inventing a parallel model.

## 2. Design

- **Audit outcome (3.9.1.1):** entity types `ROADMAP` + `ROADMAP_ITEM` added to `productEntityTypeSchema`; pre-existing `MILESTONE` type/payload untouched (explorer special-case keeps showing legacy milestones). Item kinds are a payload discriminator (`itemType`: INITIATIVE/FEATURE/MILESTONE/RELEASE/DELIVERABLE) on the single `ROADMAP_ITEM` type — hierarchy stays uniform (parentId + cycle walk copied from requirements), while milestones/releases carry their extra date fields in the same payload.
- **Service contracts (3.9.1.3):** `RoadmapsService` implements `create/get/update` (roadmaps + items), `getHistory`, `getHierarchy` now; `generate` lands in Wave B (3.9.5), `analyzeDependencies` in Wave D (3.9.9); `simulate` is contract-only (scenario DTO/input schemas in shared, implementation deferred to 3.9.13). All writes take authorization context and version-checked updates (`expectedVersion` → 409), per the blueprint's production note.
- **Events (3.9.1.4):** `ROADMAP_EVENT` constants (`roadmap.created/updated/approved`, `roadmap.item.created/updated`, `roadmap.milestone.changed`, `roadmap.scenario.created`, `roadmap.dependency.changed`) written as audit actions on every mutation; milestone date edits on milestone/release items emit `milestone.changed` instead of the generic item event.
- **Integration contracts (3.9.1.5):** roadmap/item payloads and DTOs are the stable read surface for Task Management (3.10) and Presentation Studio; requirement/goal linking rides the Relationship engine (implemented in Wave C).

## 3. Tests and gate

| Gate                                                                                                         | Result                 |
| ------------------------------------------------------------------------------------------------------------ | ---------------------- |
| Shared contracts compile into strict payload union (`ROADMAP`/`ROADMAP_ITEM` parse via `parseEntityPayload`) | pass (typecheck 21/21) |
| E2E `roadmap-workspace.spec.ts` (CRUD + 409/400 guards over the new contracts)                               | pass                   |
| Prior-stage spot regression `requirements-workspace.spec.ts` (shared union extended)                         | pass                   |

## 4. Honest deferrals

`simulate`/`Scenario` implementation (3.9.13) and roadmap approval lifecycle (3.9.18) are contract-only here. No roadmap-specific keys (REQ-style) — blueprint does not ask for human-readable item keys; UUIDs plus titles are the identity, revisited if a later subphase (export/sharing, 3.9.19) needs stable citation keys.
