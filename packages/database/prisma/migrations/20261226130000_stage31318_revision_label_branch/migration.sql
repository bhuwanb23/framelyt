-- Stage 3.13.18 (Wave 18): named versions + branch lineage on revisions.
-- Additive nullable columns; existing rows keep NULL label/branchId.

ALTER TABLE "presentation_revisions" ADD COLUMN "label" TEXT;
ALTER TABLE "presentation_revisions" ADD COLUMN "branchId" TEXT;
