# 229 — Product Analytics Monitoring & Alerts (3.14.20)

Status: complete (Wave 8 of the Stage 3.14.13–24 completion slice)
Tracker: `docs/07-development-plan/03-progress-tracker.md` row 3.14.20

## MCP evidence

Serena `user-serena` live; diagnostics on controller clean `{}`; service
LSP showed stale-Prisma-client errors after the new migration, but a
direct `tsc --noEmit` on the API passed clean — LSP cache lag only.
Headroom `user-headroom` live, 0 compressions this wave (payloads small).
RTK explicit-prefix throughout (global counter only).

## §1 Verdict

Deterministic alerting shipped without a scheduler: rules evaluate on
demand against the metric series + quality report, events persist with
dedupe keys and acknowledgement lifecycle, cooldown suppression honored.
Blueprint boundary kept: no anomaly detection, no external delivery.

## §2 Design

- Shared (`packages/shared/src/analytics.ts`): additive operators
  `MOVING_AVERAGE`, `MISSING_DATA`, `STALE_DATA` on the existing
  GT/LT/GTE/LTE/PCT_CHANGE enum; `cooldownHours` (optional on create,
  defaulted server-side to 24); `alertEventDtoSchema`,
  `evaluateAlertRuleInputSchema`, `alertEvaluationResultSchema`; pure
  `evaluateAlertRule(points, quality, rule)` — latest-vs-threshold,
  pct-change vs prior mean (signed), moving-average deviation %,
  missing/stale from quality signals; `dedupKey = rule:operator:latestPeriod`.
- Prisma: `AnalyticsAlertEvent` table + `cooldownHours` on
  `AnalyticsAlertRule`; hand-written migration
  `20261226171700_stage314_alert_events` applied via `migrate deploy`.
- API (`analytics.service.ts`): create (member; metric must exist —
  404 otherwise), list rules/events (viewer), evaluate (member; disabled
  rule → not-triggered no-event; existing dedupKey → deduped; within
  cooldown → suppressed; else event row + `lastTriggeredAt` +
  `alert.triggered` audit), acknowledge (member; optimistic
  `acknowledgedAt: null` match, 409 on double-ack).
- Web: `alerts-panel.tsx` mounted after LearningsPanel — create form
  (all 8 operators), rule list with Evaluate, evaluation result line,
  event list with Acknowledge.

## §3 Gates

| Gate                                    | Result     |
| --------------------------------------- | ---------- |
| Shared unit tests (`analytics.test.ts`) | 80/80 pass |
| Typecheck (turbo, 21 tasks)             | 21/21      |
| API + web build                         | pass       |
| E2E `analytics-alerts.spec.ts`          | 1/1 pass   |

E2E repairs during the wave: MISSING_DATA fixture needed an internal
gap (quality ranges first→last observed period by design); unknown
metric is 404 not 400.

## §4 Deferrals

- Scheduled/background evaluation and email/Slack delivery — on-demand
  in-app evaluation only (blueprint boundary).
- Anomaly detection beyond deterministic rules.
