# 179 — Wave I1: Decision Comments, Mentions & Notification Hooks (3.11.21 part 1)

Status: COMPLETE 2026-12-24. Blueprint §25 (stage_3.11.md). Tracker:
`docs/07-development-plan/03-progress-tracker.md` row 3.11.21 (I1).

## MCP evidence (this wave)

- Serena (`project-0-framelyt-serena`, live): `get_symbols_overview`
  on `document-comments.service.ts` + `find_symbol` schema fetch;
  `get_diagnostics_for_file` on the new service → clean `{}`.
- Headroom (`project-0-framelyt-headroom`, live): comment/notification
  dumps remain 0-saved class; NO-GO stands, bounded slices used.

## §1 Verdict

Notifications and reports reflect actual decision/change states
without inventing approvals (blueprint gate, part 1): six decision
notification kinds ride the 3.10 inbox with per-kind preferences,
wired into the real lifecycle/review/impact/application/comment
events — actor excluded, suppression honored, failures never break
the triggering operation.

## §2 Design

- **Shared**: `decisions/collab.ts` — comment DTO + create/update
  inputs + pure `extractMentionHandles` (full-email token first,
  then bare handles; deduped). Six kinds appended to
  `NOTIFICATION_KIND_VALUES` (append-only): `decision.review_requested`,
  `decision.commented`, `decision.mentioned`,
  `decision.status_changed`, `decision.change_impact_ready`,
  `decision.change_applied`. Missing pref = enabled (existing rule).
- **Persistence**: migration `20261224150000_stage31121_decision_comments`
  (`decision_comments`; mentionsJson = resolved member ids).
- **Service** (`decisions-comments.service.ts`): create (member;
  handles resolve against workspace membership by id/email/local-part),
  list (read), update/delete (author-only). Comment create notifies
  mentioned users + owner/reviewer (best-effort helper
  `decisions-notify.ts` over `TasksService.notifyUsers`).
- **Hooks**: lifecycle `transition` → status_changed to
  owner+reviewer; `createReview` → review_requested to assignee;
  impact `analyze` → change_impact_ready to requester+reviewer;
  application terminal → change_applied (SUCCEEDED) /
  status_changed otherwise.
- **Routes**: `POST|GET /decisions/:id/comments`,
  `PATCH|DELETE /decisions/:id/comments/:commentId`.
- **Web**: `decisions-comments-panel.tsx` beside evidence in the
  detail column + client fns.

## §3 Tests / gates

| Gate                                                                 | Result                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared units (`extractMentionHandles`: email tokens, dedupe, bare-@) | 103/103 pass (+2)                                                                                                                                                                                                                                                         |
| API build, web build                                                 | pass (fixed `requesterId` field name; panel null-guard)                                                                                                                                                                                                                   |
| Typecheck (turbo)                                                    | 21/21                                                                                                                                                                                                                                                                     |
| E2E `decision-collab.spec.ts`                                        | pass — review_requested + mentioned + status_changed + commented notifications observed in inbox, mention resolution, pref suppression (muted mention produces no new notification), viewer 403, outsider 404, non-author patch 403, author patch/delete, UI comment post |
| Serena diagnostics (new service)                                     | clean                                                                                                                                                                                                                                                                     |

## §4 Deferrals

- Reports/digest/dashboard (blueprint §25 rest) — Wave I2.
- Threaded replies / resolve-state on comments — flat list in v1
  (DocumentComment precedent supports threads later).
- External send (email/Slack) — export-only per human-control rule.
