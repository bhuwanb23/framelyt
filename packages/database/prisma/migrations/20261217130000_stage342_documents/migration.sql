-- 3.4.2: Document Studio metadata, 1:1 with artifacts. Content stays in
-- artifact_revisions (contentFormat JSON holds ProseMirror JSON).
CREATE TABLE "documents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "artifactId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'CUSTOM',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "documents_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "documents_artifactId_key" ON "documents"("artifactId");

CREATE INDEX "documents_documentType_idx" ON "documents"("documentType");
