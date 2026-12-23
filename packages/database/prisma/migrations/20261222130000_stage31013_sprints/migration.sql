-- CreateTable
CREATE TABLE "sprints" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "goal" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "capacityHours" REAL,
    "retrospective" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "sprints_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'TASK',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'FEATURE_IMPLEMENTATION',
    "status" TEXT NOT NULL DEFAULT 'BACKLOG',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "priorityRank" INTEGER NOT NULL DEFAULT 0,
    "parentId" TEXT,
    "assigneeId" TEXT,
    "estimateValue" REAL,
    "estimateUnit" TEXT NOT NULL DEFAULT 'HOURS',
    "estimateUncertain" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATETIME,
    "dueDate" DATETIME,
    "sprintId" TEXT,
    "acceptanceCriteriaJson" TEXT NOT NULL DEFAULT '[]',
    "sourceLinksJson" TEXT NOT NULL DEFAULT '[]',
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tasks_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "tasks" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "tasks_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "sprints" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_tasks" ("acceptanceCriteriaJson", "archivedAt", "assigneeId", "createdAt", "description", "dueDate", "estimateUncertain", "estimateUnit", "estimateValue", "id", "key", "kind", "parentId", "priority", "priorityRank", "projectId", "sourceLinksJson", "status", "title", "type", "updatedAt", "version", "workspaceId") SELECT "acceptanceCriteriaJson", "archivedAt", "assigneeId", "createdAt", "description", "dueDate", "estimateUncertain", "estimateUnit", "estimateValue", "id", "key", "kind", "parentId", "priority", "priorityRank", "projectId", "sourceLinksJson", "status", "title", "type", "updatedAt", "version", "workspaceId" FROM "tasks";
DROP TABLE "tasks";
ALTER TABLE "new_tasks" RENAME TO "tasks";
CREATE INDEX "tasks_projectId_status_idx" ON "tasks"("projectId", "status");
CREATE INDEX "tasks_projectId_sprintId_idx" ON "tasks"("projectId", "sprintId");
CREATE INDEX "tasks_parentId_idx" ON "tasks"("parentId");
CREATE UNIQUE INDEX "tasks_projectId_key_key" ON "tasks"("projectId", "key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "sprints_projectId_status_idx" ON "sprints"("projectId", "status");

