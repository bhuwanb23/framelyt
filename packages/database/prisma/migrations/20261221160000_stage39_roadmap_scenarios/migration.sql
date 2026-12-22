-- Stage 3.9.13: AI scenario simulations (cloned assumptions + snapshot).

CREATE TABLE "roadmap_scenarios" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "assumptionsJson" TEXT NOT NULL DEFAULT '{}',
    "snapshotJson" TEXT NOT NULL DEFAULT '{}',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_scenarios_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_scenarios_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "roadmap_scenarios_roadmapId_idx" ON "roadmap_scenarios"("roadmapId");
CREATE INDEX "roadmap_scenarios_projectId_idx" ON "roadmap_scenarios"("projectId");
