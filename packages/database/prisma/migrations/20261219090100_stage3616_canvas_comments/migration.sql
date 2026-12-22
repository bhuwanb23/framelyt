-- CreateTable (3.6.16: canvas collaboration comments)
CREATE TABLE "canvas_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "canvasId" TEXT NOT NULL,
    "elementId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentionsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "canvas_comments_canvasId_fkey" FOREIGN KEY ("canvasId") REFERENCES "canvases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "canvas_comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "canvas_comments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "canvas_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "canvas_comments_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "canvas_comments_canvasId_createdAt_idx" ON "canvas_comments"("canvasId", "createdAt");
