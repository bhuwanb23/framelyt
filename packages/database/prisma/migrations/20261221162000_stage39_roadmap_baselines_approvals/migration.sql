-- Stage 3.9.18: immutable roadmap baselines + approval requests.

CREATE TABLE "roadmap_baselines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "snapshotJson" TEXT NOT NULL DEFAULT '{}',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_baselines_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_baselines_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "roadmap_baselines_roadmapId_idx" ON "roadmap_baselines"("roadmapId");
CREATE INDEX "roadmap_baselines_projectId_idx" ON "roadmap_baselines"("projectId");

CREATE TABLE "roadmap_approval_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_approval_requests_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_approval_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "roadmap_approval_requests_roadmapId_idx" ON "roadmap_approval_requests"("roadmapId");
CREATE INDEX "roadmap_approval_requests_projectId_idx" ON "roadmap_approval_requests"("projectId");
