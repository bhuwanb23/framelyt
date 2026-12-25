-- CreateTable
CREATE TABLE "collaboration_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "anchorId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sourceRefsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    "editedAt" DATETIME,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "collaboration_comments_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collaboration_comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "collaboration_comments" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "collaboration_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "collaboration_comments_workspaceId_targetType_targetId_createdAt_idx" ON "collaboration_comments"("workspaceId", "targetType", "targetId", "createdAt");

-- CreateIndex
CREATE INDEX "collaboration_comments_parentId_idx" ON "collaboration_comments"("parentId");
