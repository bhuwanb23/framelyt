# Stage 3.6.10 — Selection-Aware AI (Implementation Plan)

Status: Implemented against §14 of `docs/plans/stage_3.6.md` (subphase 3.6.10), lean-complete per locked decision. Tracker: `docs/07-development-plan/03-progress-tracker.md`.

## 1. Verdict on the written plan

Sound. The blueprint asks that AI "analyze only the selected flow and relevant connected context" — implemented as a server-enforced scope, not a prompt suggestion: out-of-scope operations are rejected by the applier even if the model emits them.

## 2. Design

- **Shared** (`selection-context.ts`): pure `buildSelectionContext(document, {elementIds, connectionIds})` → selected elements, touching connections, group ancestors, 1-hop neighbors, and the `allowedTargetIds` allow-list. `summarizeDocumentForAi` renders the bounded prompt summary (also used unscoped by 3.6.9).
- **API**: `ai-edit-preview` accepts optional `selection`; ids are validated against the stored document (unknown → 400), context is built server-side from stored state (client cannot smuggle scope), and the applier runs with `allowedTargetIds` (new elements always allowed; CONNECT endpoints and DISCONNECT targets must be in scope). The prompt instructs the model to operate within scope as a second, redundant guard.
- **Web**: the AI panel shows selection context chips (element labels + selected-connection chip) from the studio's existing `selectedIds`/`selectedConnectionId` state and attaches the selection automatically; quick-action presets include "Identify missing edge cases in this flow".

## 3. Tests and gate

- **Unit:** shared context tests (neighbor inclusion, sticky outside scope excluded); API test: mocked model emitting an op against an out-of-scope sticky → 400, nothing saved.
- **E2E** (`canvas-ai.spec.ts`): select a node → chips show in panel → preset prompt → scoped preview → Reject leaves the 7-node canvas untouched.

Gate (blueprint §14): operations target the intended selected elements and preserve unrelated content — proven above.

## 4. Honest deferrals

1-hop neighborhood only (no transitive closure controls); no per-element include/exclude editing of context chips (chips reflect canvas selection directly).
