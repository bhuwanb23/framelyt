-- 3.5.19: continuous research monitors (DB-backed, in-process scheduler).
CREATE TABLE "research_monitors" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "capability" TEXT,
    "sourceIdsJson" TEXT NOT NULL DEFAULT '[]',
    "frequencyMinutes" INTEGER NOT NULL DEFAULT 1440,
    "budgetJson" TEXT NOT NULL DEFAULT '{}',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" DATETIME,
    "lastStatus" TEXT NOT NULL DEFAULT 'NEVER_CHECKED',
    "lastError" TEXT,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_monitors_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "research_monitors_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_monitors_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_monitors_enabled_lastCheckedAt_idx" ON "research_monitors"("enabled", "lastCheckedAt");
CREATE INDEX "research_monitors_sessionId_idx" ON "research_monitors"("sessionId");
