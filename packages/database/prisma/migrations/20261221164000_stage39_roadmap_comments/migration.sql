-- Stage 3.9.20: threaded roadmap comments with stored-only mentions.

CREATE TABLE "roadmap_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "itemId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentionsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_comments_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "roadmap_comments_roadmapId_idx" ON "roadmap_comments"("roadmapId");
CREATE INDEX "roadmap_comments_projectId_idx" ON "roadmap_comments"("projectId");
CREATE INDEX "roadmap_comments_itemId_idx" ON "roadmap_comments"("itemId");
