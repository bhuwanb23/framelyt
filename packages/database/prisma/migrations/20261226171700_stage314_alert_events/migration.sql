-- Stage 3.14.20: alert rule cooldown + alert event history
-- (deterministic evaluation, dedupe by rule+operator+period,
-- acknowledgement tracking). Cooldown default 24h.

ALTER TABLE "analytics_alert_rules" ADD COLUMN "cooldownHours" INTEGER NOT NULL DEFAULT 24;

CREATE TABLE "analytics_alert_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "alertRuleId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "threshold" REAL NOT NULL,
    "observedValue" REAL,
    "dedupKey" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "triggeredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" DATETIME,
    "acknowledgedById" TEXT
);

CREATE INDEX "analytics_alert_events_projectId_triggeredAt_idx" ON "analytics_alert_events"("projectId", "triggeredAt");
CREATE INDEX "analytics_alert_events_alertRuleId_triggeredAt_idx" ON "analytics_alert_events"("alertRuleId", "triggeredAt");
CREATE INDEX "analytics_alert_events_dedupKey_idx" ON "analytics_alert_events"("dedupKey");
