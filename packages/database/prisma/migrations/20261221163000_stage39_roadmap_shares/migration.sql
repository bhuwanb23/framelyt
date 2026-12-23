-- Stage 3.9.19: roadmap share links (hashed tokens, expiring/revocable).

CREATE TABLE "roadmap_shares" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME,
    "revokedAt" DATETIME,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_shares_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_shares_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "roadmap_shares_tokenHash_key" ON "roadmap_shares"("tokenHash");
CREATE INDEX "roadmap_shares_roadmapId_idx" ON "roadmap_shares"("roadmapId");
CREATE INDEX "roadmap_shares_projectId_idx" ON "roadmap_shares"("projectId");
