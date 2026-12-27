-- Stage 3.14.22: analytics bookmarks + analysis notebook entries

CREATE TABLE "analytics_bookmarks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "analytics_bookmarks_userId_targetType_targetId_key" ON "analytics_bookmarks"("userId", "targetType", "targetId");
CREATE INDEX "analytics_bookmarks_projectId_userId_idx" ON "analytics_bookmarks"("projectId", "userId");

CREATE TABLE "analytics_notebook_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "metricId" TEXT,
    "analysisId" TEXT,
    "resultSummary" TEXT NOT NULL,
    "interpretation" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "analytics_notebook_entries_projectId_createdAt_idx" ON "analytics_notebook_entries"("projectId", "createdAt");
