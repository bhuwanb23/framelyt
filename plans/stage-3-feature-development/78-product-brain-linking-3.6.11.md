# Stage 3.6.11 — Product Brain Linking (Implementation Plan)

Status: Implemented against §15 of `docs/plans/stage_3.6.md` (subphase 3.6.11), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound, with the storage decision recorded: no new link tables. `ProductEntity` is canonical, and the link (entity id/type, LIVE/PINNED mode, referenced + last-synced versions) rides on the element inside versioned revision JSON — every link change is therefore revisioned and auditable for free. `ChangeRecord` already exists for 3.6.12 to consume.

## 2. Design

- **Shared** (`element.ts`, backward-compatible optional fields on `elementBase`): `entityType`, `linkMode (LIVE|PINNED)`, `referencedVersion`, `lastSyncedVersion`; `LINK_ENTITY` op extended with the same bookkeeping. Pure helpers in `brain-links.ts`: `collectLinkedElements/Ids`, `computeLinkState` (broken = missing/archived; stale = entity version past the mode's baseline).
- **API** (`canvas-brain.service.ts`): `GET /canvases/:id/links` resolves each linked element against its project-scoped `ProductEntity`, attaching live `{title,status,version}`, broken/stale flags, and the latest `ChangeRecord` (versionFrom/To + changed fields). Save path hardened: `assertLinkedEntitiesExist` (canvas-mapper) runs on create + revision save — links must exist in-project (400 otherwise; archived links allowed and render broken, the honest state).
- **Web** (`canvas-link-picker.tsx` in the inspector): entity picker (all project entities, DRAFT included), LIVE/PINNED toggle, link/unlink/refresh; product-card snapshots sync title/status/version on link/refresh. Studio shows broken/stale in the status strip (full badge treatment lands with 3.6.12's strip; per-element rings deferred honestly in plan 79).

## 3. Tests and gate

- **Unit:** shared link-state tests (stale pinned, broken missing/archived never stale, id collection across elements+connections); API test: links resolve with stale=true and latest-change fields after an entity bump.
- **E2E** (`canvas-brain-living.spec.ts` first half): node linked PINNED to a real requirement → picker confirms the link → autosave persists it.

Gate (blueprint §15): a canvas element references a real requirement and resolves its canonical record (title/status/version + change history) — proven above; navigation to the canonical record reuses the existing entity surfaces rather than a new page.

## 4. Honest deferrals

No cross-canvas link index/backlinks view (query per canvas only); connection-level links resolve through save validation but the picker is element-based; "open linked entity" deep-linking from canvas elements is limited to resolved-detail display since entity tabs are not a uniform IDE surface yet.
