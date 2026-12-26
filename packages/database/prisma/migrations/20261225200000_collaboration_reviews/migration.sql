-- CreateTable
CREATE TABLE "review_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "baseVersion" INTEGER,
    "requesterId" TEXT NOT NULL,
    "preparedByAgentRunId" TEXT,
    "approvalRequestId" TEXT,
    "decisionNote" TEXT,
    "dueAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "review_requests_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "review_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "review_request_reviewers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reviewId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "respondedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "review_request_reviewers_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "review_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "review_request_reviewers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "review_requests_workspaceId_targetType_targetId_createdAt_idx" ON "review_requests"("workspaceId", "targetType", "targetId", "createdAt");

-- CreateIndex
CREATE INDEX "review_requests_requesterId_idx" ON "review_requests"("requesterId");

-- CreateIndex
CREATE INDEX "review_request_reviewers_userId_state_idx" ON "review_request_reviewers"("userId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "review_request_reviewers_reviewId_userId_key" ON "review_request_reviewers"("reviewId", "userId");
