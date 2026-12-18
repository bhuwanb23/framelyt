-- 3.5.16: Research Synthesis Engine reports. The validated report payload
-- lives in reportJson; artifactId links to the Document Studio artifact that
-- renders it (plain id, like ResearchFinding.brainEntityId).
CREATE TABLE "research_reports" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artifactId" TEXT,
    "reportJson" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "research_reports_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_reports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_reports_sessionId_type_createdAt_idx" ON "research_reports"("sessionId", "type", "createdAt");
