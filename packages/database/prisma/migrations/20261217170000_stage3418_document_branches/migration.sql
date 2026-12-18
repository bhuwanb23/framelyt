-- Stage 3.4.18: lean Document Branches (duplicate-backed).
-- A branch is an ordinary document duplicated from a source document and
-- stamped with branchOfArtifactId + branchName. Compare is read-only;
-- applying changes back goes through the existing suggest-edit pipeline.
-- No automatic merge in this cut.

ALTER TABLE "documents" ADD COLUMN "branchOfArtifactId" TEXT;
ALTER TABLE "documents" ADD COLUMN "branchName" TEXT;

CREATE INDEX "documents_branchOfArtifactId_idx" ON "documents"("branchOfArtifactId");
