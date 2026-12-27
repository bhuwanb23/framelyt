-- Stage 3.14.15: experiment planning fields (hypothesis/metrics/plan frozen after DRAFT at API level).

ALTER TABLE "analytics_experiments" ADD COLUMN "targetPopulation" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "controlKey" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "primaryMetricId" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "guardrailMetricIdsJson" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "assignmentMethod" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "plannedSampleSize" INTEGER;
ALTER TABLE "analytics_experiments" ADD COLUMN "successCriteria" TEXT;
ALTER TABLE "analytics_experiments" ADD COLUMN "decisionEntityId" TEXT;
