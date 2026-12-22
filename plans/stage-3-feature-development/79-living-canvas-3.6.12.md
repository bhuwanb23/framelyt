# Stage 3.6.12 — Living Canvas Intelligence (Implementation Plan)

Status: Implemented against §16 of `docs/plans/stage_3.6.md` (subphase 3.6.12), lean-complete per locked decision (on-demand detection; user-confirmed over event-driven background jobs). Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

The blueprint's flow (detect → identify → propose → highlight → approve → apply, history preserved) is implemented faithfully, with detection made synchronous and free: link versions stored in 3.6.11 are compared against current `ProductEntity.version` at resolve time. No AI call happens until the user asks to review a stale node, which also bounds cost — the main objection to the event-driven variant.

## 2. Design

- **Detection**: `GET /canvases/:id/links` (3.6.11) computes stale per link (mode baseline vs current version) and attaches the latest `ChangeRecord` (fields + versionFrom/To). Studio refetches links on load and after each saved revision (`use-canvas-links.ts`).
- **Highlight**: studio status strip "⚠ N stale links, M broken — Review" (`canvas-studio-status.tsx`, extracted from the studio shell); Review opens the AI panel in refresh mode.
- **Correction**: `POST /canvases/:id/ai-refresh-preview {elementIds, baseRevision}` scopes the 3.6.9 edit pipeline to the stale elements, injecting each entity's current state + latest change (e.g. mandatory→optional) into the prompt. Apply reuses `ai-edit/apply`; the model's LINK_ENTITY touch stamps `lastSyncedVersion`/`referencedVersion` to the current entity version, clearing staleness. Every step is a new immutable revision (history preserved by construction).
- **Web**: AI panel gains the stale-elements card ("Preview correction") alongside normal editing; after apply the strip clears via the revision-triggered link refetch.

## 3. Tests and gate

- **Unit/API:** shared stale computation (plan 78); API refresh test — preview updates the linked node label and stamps version 3, persists nothing.
- **E2E** (`canvas-brain-living.spec.ts`): PINNED-link a node to "Users must verify their email" → PATCH the requirement to "optional" (v1→v2) → reload → stale strip visible → Review → Preview correction → Apply → node shows the refreshed label and the strip clears.

Gate (blueprint §16): a changed requirement produces a relevant, approvable diagram correction without modifying unrelated elements — proven above.

## 4. Honest deferrals

No background scanning, review-queue inbox, notifications, or project-wide stale index (per-canvas on-open detection only — a project scan endpoint is the named follow-up); no automatic application ever (approval is the mechanism); per-element amber rings on the SVG itself deferred — the strip + panel carry the affordance in this cut (accessibility: the strip is a text status with a labelled Review button).
