# Stage 3.1 known limitations (as of 3.1.12)

These limits are true today. Do not present them as fixed.

## AI and agent

- No real AI provider is connected. Replies come from a test provider with fixed
  caller-supplied steps. The model does not choose tools and does not write tokens.
- The AI panel cannot create a proposed change on its own. In every mode it sends
  read-only steps (workspace.read, project.read, artifact.read / entity.read,
  knowledge.search). Proposed changes are created through the Stage 2 agent API.
- Agent runs execute in-process. A server restart loses an in-flight run. Cancel is
  checked between steps (cooperative), not instant.

## Search and knowledge

- Search is keyword only. Semantic and hybrid modes return 400 by design.
- Only 2 of the 8 domain events are wired (artifact.created, artifact.updated).

## Session and storage

- Session, favorites, recent searches, and assistant history live in browser storage
  on one device. There is no per-user settings API, so there is no cross-device sync.
- Unsaved editor text is not persisted. Fullscreen is never restored after reload.
- The bottom panel loads approvals on mount. Its Refresh button reloads activity, not
  approvals. Approvals refresh when you open Overview.
- An open editor keeps its loaded draft after another path saves the artifact.
  Close and reopen the tab to load the new content.

## UI and accessibility

- There is no toast system. Messages use panels, inline errors, and the status bar.
- Accessibility is WCAG 2.2 AA-oriented. It is not a certification. The axe test
  disables the color-contrast rule; contrast was fixed by hand (muted text #595959).

## Infrastructure not live-tested

- Docker: no Docker on this machine. Compose files exist but were never run.
- Redis / BullMQ: workers fall back to in-process when Redis is not reachable.
  The Redis path is coded, not live-tested.
- CI: a GitHub workflow file exists (`.github/workflows/ci.yml`). It has never run
  on GitHub, so "CI passing" cannot be claimed.

## Names and docs

- npm package names are still `@onesource/*`. Visible UI, API text, and logs use Framelyt.
- Some older docs still say OneSource in places.
- `docs/09-stage2-handoff/01-architecture.md` has one stale line ("There is no audit
  read route yet"). The audit route exists since the Stage 2 final check.

## Explorer

- No drag-and-drop. There is no folder field, so ordering is by group and name.
- Entity duplicate is not offered in the explorer.
