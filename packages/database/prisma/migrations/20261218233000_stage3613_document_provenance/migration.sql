-- AlterTable: Stage 3.6.13 visual-to-artifact conversion provenance.
-- Documents converted from a canvas record the source canvas artifact id
-- and the originating element ids (JSON array), mirroring branchOfArtifactId.
ALTER TABLE "documents" ADD COLUMN "sourceArtifactId" TEXT;
ALTER TABLE "documents" ADD COLUMN "sourceElementIdsJson" TEXT NOT NULL DEFAULT '[]';
