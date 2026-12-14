-- CreateTable
CREATE TABLE "approval_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "stagedChangeId" TEXT NOT NULL,
    "proposedAction" TEXT NOT NULL DEFAULT 'EDIT_ARTIFACT',
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "baseVersion" INTEGER NOT NULL,
    "preview" TEXT NOT NULL DEFAULT '',
    "proposedContent" TEXT NOT NULL DEFAULT '',
    "requesterId" TEXT NOT NULL,
    "reviewerId" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "approval_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "approval_requests_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "approval_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "approval_requests_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "approval_requests_stagedChangeId_key" ON "approval_requests"("stagedChangeId");

-- CreateIndex
CREATE INDEX "approval_requests_projectId_state_idx" ON "approval_requests"("projectId", "state");

-- CreateIndex
CREATE INDEX "approval_requests_requesterId_idx" ON "approval_requests"("requesterId");
