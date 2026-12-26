-- Stage 3.14.5: tie each import record to its target metric.

ALTER TABLE "analytics_data_imports" ADD COLUMN "metricId" TEXT;
CREATE INDEX "analytics_data_imports_metricId_idx" ON "analytics_data_imports"("metricId");
