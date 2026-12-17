-- Stage 3.4.15: persisted document quality reports (findings + resolutions).
CREATE TABLE "document_quality_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "artifactId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "findingsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "document_quality_reports_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_quality_reports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "document_quality_reports_artifactId_createdAt_idx" ON "document_quality_reports"("artifactId", "createdAt");
