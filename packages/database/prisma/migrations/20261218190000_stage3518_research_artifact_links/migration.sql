-- 3.5.18: lineage from research sessions/findings to generated artifacts.
CREATE TABLE "research_artifact_links" (
    "id" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "workflow" TEXT NOT NULL,
    "findingIdsJson" TEXT NOT NULL DEFAULT '[]',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_artifact_links_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "research_artifact_links_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_artifact_links_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "research_artifact_links_artifactId_key" ON "research_artifact_links"("artifactId");
CREATE INDEX "research_artifact_links_sessionId_workflow_idx" ON "research_artifact_links"("sessionId", "workflow");
