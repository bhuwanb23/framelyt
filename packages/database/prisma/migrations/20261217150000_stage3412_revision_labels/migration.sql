-- Stage 3.4.12: optional human-readable name/note on artifact revisions.
-- Nullable columns; existing revision rows are untouched (label/note NULL).
ALTER TABLE "artifact_revisions" ADD COLUMN "label" TEXT;
ALTER TABLE "artifact_revisions" ADD COLUMN "note" TEXT;
