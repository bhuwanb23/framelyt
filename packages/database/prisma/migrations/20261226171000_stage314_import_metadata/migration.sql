-- Stage 3.14.5: import provenance metadata (content hash, schema
-- version, validation/rejection report) on analytics_data_imports.

ALTER TABLE "analytics_data_imports" ADD COLUMN "contentHash" TEXT;
ALTER TABLE "analytics_data_imports" ADD COLUMN "schemaVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "analytics_data_imports" ADD COLUMN "validationJson" TEXT;
