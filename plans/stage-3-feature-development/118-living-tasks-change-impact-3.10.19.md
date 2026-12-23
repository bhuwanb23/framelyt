# 118 — Living Tasks & Change Impact (3.10.19)

## Engine

Pure `analyzeRequirementChange(beforeText, afterText, requirementId, tasks, activeSprintIds)` in shared contracts:

- **Scope diff** — tokenize both statements (lowercase `[a-z0-9]+`, len ≥3, stopwords dropped); `removedTerms` / `addedTerms` are the set differences.
- **Direct impacts** — tasks source-linked (`REQUIREMENT`) to the requirement whose title/description mentions a removed term.
- **Possible impacts** — linked tasks without a removed-term mention that share an epic root with a direct task, or sit in an ACTIVE sprint.
- **Proposed changes** — per direct task/field (`title` confidence 0.8, `description` 0.6, +0.1 multi-term, cap 0.95): removed terms replaced by `addedTerms[0]` (case-preserving). Each carries `changeId` (`taskId#field`), before/after, rationale, matched terms, tier, ACTIVE-sprint flag. No added term → flagged, no proposal.
- **Consequences (warnings only)** — ACTIVE-sprint impacted tasks and milestone links are reported with explicit warnings. Proposals never touch status or sprint membership: **ACTIVE sprint work is never auto-cancelled or modified** — the hard spec rule.

## API

- **Hook:** `ProductBrainService.updateEntity` — when a REQUIREMENT statement changes and tasks link to it, `TasksService.recordRequirementStatementChange(onlyIfLinked)` persists a PENDING `TaskChangeImpact` (best-effort: never blocks the entity update, never writes tasks).
- `POST /projects/:id/tasks/impacts/analyze {requirementId, beforeText, afterText}` — explicit analysis (member+), always persists PENDING.
- `GET .../impacts` (PENDING first), `GET .../impacts/:impactId`.
- `POST .../impacts/:impactId/approve {changeIds}` — applies **only selected** changes through the normal `updateTask` path (fresh version fetched per task; version/activity/audit all fire) → APPLIED. Re-deciding → 409.
- `POST .../impacts/:impactId/reject` → REJECTED, zero writes.

## UI

Living Tasks panel in Execution Studio: pending impact rows (before→after, proposal count, ACTIVE-sprint/milestone badges), detail with statement diff, removed/added terms, consequence warnings, per-change before/after with checkboxes (default checked), Approve selected / Reject.

## Gates proven

Unit: spec's Google→Microsoft example — direct hits on Google OAuth button + Google testing tasks, possible-tier for epic sibling and ACTIVE-sprint linked task, unlinked "Google branding audit" excluded, milestone consequence surfaced; removal-without-replacement flags without proposing. API `Subphase 3.10.19`: Brain statement PATCH creates exactly one PENDING impact with exact direct/possible sets; tasks untouched pre-approval; subset approve rewrites only the selected title; reject applies nothing; ACTIVE-sprint task keeps status + membership throughout; outsider 404.
