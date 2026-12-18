-- Stage 3.5.3: AI Research Studio persistence.
-- Research sessions, plans, runs, sources, findings, and the evidence link
-- table. Content/entities/reports stay with existing platform services.

CREATE TABLE "research_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "depth" TEXT NOT NULL DEFAULT 'standard',
    "scope" TEXT,
    "geographicScope" TEXT,
    "industryScope" TEXT,
    "timeScope" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "limitsJson" TEXT NOT NULL DEFAULT '{}',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_sessions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_sessions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_sessions_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_sessions_projectId_updatedAt_idx" ON "research_sessions"("projectId", "updatedAt");
CREATE INDEX "research_sessions_workspaceId_idx" ON "research_sessions"("workspaceId");

CREATE TABLE "research_plans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "summary" TEXT NOT NULL,
    "planJson" TEXT NOT NULL DEFAULT '{}',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_plans_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_plans_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "research_plans_sessionId_version_key" ON "research_plans"("sessionId", "version");
CREATE INDEX "research_plans_sessionId_idx" ON "research_plans"("sessionId");

CREATE TABLE "research_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "planId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "limitsJson" TEXT NOT NULL DEFAULT '{}',
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_runs_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_runs_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_runs_sessionId_createdAt_idx" ON "research_runs"("sessionId", "createdAt");

CREATE TABLE "research_sources" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'UPLOAD',
    "url" TEXT,
    "title" TEXT NOT NULL,
    "publisher" TEXT,
    "author" TEXT,
    "publishedAt" DATETIME,
    "retrievedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentHash" TEXT NOT NULL,
    "trust" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "excerpt" TEXT,
    "knowledgeSourceId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_sources_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_sources_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_sources_sessionId_createdAt_idx" ON "research_sources"("sessionId", "createdAt");

CREATE TABLE "research_findings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "notes" TEXT,
    "brainEntityId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_findings_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_findings_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_findings_sessionId_createdAt_idx" ON "research_findings"("sessionId", "createdAt");

CREATE TABLE "research_evidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "findingId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_evidence_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "research_findings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_evidence_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "research_sources" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "research_evidence_findingId_sourceId_key" ON "research_evidence"("findingId", "sourceId");
CREATE INDEX "research_evidence_sourceId_idx" ON "research_evidence"("sourceId");
