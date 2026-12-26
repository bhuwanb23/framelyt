-- Stage 3.14.10: saved analytics dashboards (version-checked widgets).

CREATE TABLE "analytics_dashboards" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "widgetsJson" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE INDEX "analytics_dashboards_projectId_idx" ON "analytics_dashboards"("projectId");
