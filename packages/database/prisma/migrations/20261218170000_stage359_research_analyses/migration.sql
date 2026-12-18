-- 3.5.9: lean engine analysis snapshots (market + competitor share table).
CREATE TABLE "research_analyses" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "runId" TEXT,
    "reportJson" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_analyses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "research_analyses_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_analyses_runId_fkey" FOREIGN KEY ("runId") REFERENCES "research_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "research_analyses_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_analyses_sessionId_kind_createdAt_idx" ON "research_analyses"("sessionId", "kind", "createdAt");
CREATE INDEX "research_analyses_runId_idx" ON "research_analyses"("runId");
