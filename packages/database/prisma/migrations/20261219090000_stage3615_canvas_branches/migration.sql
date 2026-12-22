-- AlterTable (3.6.15: lean canvas branches on the Artifact Engine)
ALTER TABLE "canvases" ADD COLUMN "branchOfArtifactId" TEXT;
ALTER TABLE "canvases" ADD COLUMN "branchName" TEXT;

-- CreateIndex
CREATE INDEX "canvases_branchOfArtifactId_idx" ON "canvases"("branchOfArtifactId");
