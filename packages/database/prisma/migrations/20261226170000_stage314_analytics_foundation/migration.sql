-- Stage 3.14.1/3.14.2: Product Analytics foundation side tables.
-- Canonical metric definitions live on METRIC ProductEntity rows;
-- these tables hold definition history, measurements, sources,
-- imports, saved analyses, experiments, outcome reviews,
-- learnings, and alert rules (loose ids, no foreign keys by design).

CREATE TABLE "analytics_metric_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "metricId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definitionJson" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "analytics_metric_versions_metricId_version_key" ON "analytics_metric_versions"("metricId", "version");
CREATE INDEX "analytics_metric_versions_metricId_idx" ON "analytics_metric_versions"("metricId");

CREATE TABLE "metric_measurements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "metricId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "timeGrain" TEXT NOT NULL DEFAULT 'DAY',
    "value" REAL NOT NULL,
    "numerator" REAL,
    "denominator" REAL,
    "dimensionsJson" TEXT NOT NULL DEFAULT '{}',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "dataSourceId" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "metric_measurements_metricId_periodStart_idx" ON "metric_measurements"("metricId", "periodStart");
CREATE INDEX "metric_measurements_projectId_periodStart_idx" ON "metric_measurements"("projectId", "periodStart");

CREATE TABLE "analytics_data_sources" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "configJson" TEXT NOT NULL DEFAULT '{}',
    "lastSyncAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "analytics_data_sources_projectId_idx" ON "analytics_data_sources"("projectId");

CREATE TABLE "analytics_data_imports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "dataSourceId" TEXT,
    "format" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "acceptedCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

CREATE INDEX "analytics_data_imports_projectId_idx" ON "analytics_data_imports"("projectId");

CREATE TABLE "analytics_analyses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "specJson" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "analytics_analyses_projectId_idx" ON "analytics_analyses"("projectId");

CREATE TABLE "analytics_experiments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "metricId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "variantsJson" TEXT NOT NULL,
    "startsAt" DATETIME,
    "endsAt" DATETIME,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "analytics_experiments_projectId_key_key" ON "analytics_experiments"("projectId", "key");
CREATE INDEX "analytics_experiments_projectId_idx" ON "analytics_experiments"("projectId");

CREATE TABLE "analytics_experiment_results" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "experimentId" TEXT NOT NULL,
    "variantKey" TEXT NOT NULL,
    "metricId" TEXT,
    "sampleSize" INTEGER NOT NULL DEFAULT 0,
    "numerator" REAL,
    "denominator" REAL,
    "value" REAL NOT NULL,
    "statsJson" TEXT,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "analytics_experiment_results_experimentId_idx" ON "analytics_experiment_results"("experimentId");

CREATE TABLE "analytics_outcome_reviews" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "decisionEntityId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "baselineValue" REAL,
    "currentValue" REAL,
    "deltaPct" REAL,
    "verdict" TEXT,
    "summary" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "analytics_outcome_reviews_projectId_idx" ON "analytics_outcome_reviews"("projectId");
CREATE INDEX "analytics_outcome_reviews_decisionEntityId_idx" ON "analytics_outcome_reviews"("decisionEntityId");

CREATE TABLE "product_learnings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "conclusion" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL DEFAULT '[]',
    "decisionEntityId" TEXT,
    "metricEntityId" TEXT,
    "nextAction" TEXT,
    "ownerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "product_learnings_projectId_idx" ON "product_learnings"("projectId");

CREATE TABLE "analytics_alert_rules" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "threshold" REAL NOT NULL,
    "windowDays" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastTriggeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "analytics_alert_rules_projectId_idx" ON "analytics_alert_rules"("projectId");
CREATE INDEX "analytics_alert_rules_metricId_idx" ON "analytics_alert_rules"("metricId");
