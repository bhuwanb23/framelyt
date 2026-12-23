-- CreateTable
CREATE TABLE "decision_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "decisionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "changeReason" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "decision_revisions_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "decision_revisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "decision_revisions_decisionId_version_key" ON "decision_revisions"("decisionId", "version");

-- CreateIndex
CREATE INDEX "decision_revisions_projectId_idx" ON "decision_revisions"("projectId");

-- CreateTable
CREATE TABLE "decision_reviews" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "decisionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "decision_reviews_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "decision_reviews_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "decision_reviews_decisionId_idx" ON "decision_reviews"("decisionId");

-- CreateIndex
CREATE INDEX "decision_reviews_projectId_idx" ON "decision_reviews"("projectId");

-- CreateTable
CREATE TABLE "decision_evidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "decisionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "stance" TEXT NOT NULL DEFAULT 'CONTEXT',
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "sourceUrl" TEXT,
    "entityId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "decision_evidence_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "decision_evidence_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "decision_evidence_decisionId_idx" ON "decision_evidence"("decisionId");

-- CreateIndex
CREATE INDEX "decision_evidence_projectId_idx" ON "decision_evidence"("projectId");

-- CreateTable
CREATE TABLE "change_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "changeKey" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "reason" TEXT NOT NULL,
    "initiatingDecisionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "requesterId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "targetEntityIdsJson" TEXT NOT NULL DEFAULT '[]',
    "operationsJson" TEXT NOT NULL DEFAULT '[]',
    "impactAssessmentJson" TEXT,
    "expectedVersionsJson" TEXT NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "change_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "change_requests_projectId_idx" ON "change_requests"("projectId");

-- CreateIndex
CREATE INDEX "change_requests_status_idx" ON "change_requests"("status");
