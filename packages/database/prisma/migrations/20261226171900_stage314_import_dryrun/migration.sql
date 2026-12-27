-- Stage 3.14.23: mark dry-run imports so idempotent-import
-- dedupe only replays imports that actually wrote measurements.

ALTER TABLE "analytics_data_imports" ADD COLUMN "dryRun" BOOLEAN NOT NULL DEFAULT false;
