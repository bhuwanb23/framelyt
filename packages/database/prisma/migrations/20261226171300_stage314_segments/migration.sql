-- Stage 3.14.14: saved analytics segments (named dimension filter sets).

CREATE TABLE "analytics_segments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definitionJson" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "analytics_segments_projectId_key_key" ON "analytics_segments"("projectId", "key");
CREATE INDEX "analytics_segments_projectId_idx" ON "analytics_segments"("projectId");
