-- Stage 3.9 foundation: roadmap revision snapshots + capacity planning tables.
-- Roadmap/items themselves are ProductEntity rows (types ROADMAP / ROADMAP_ITEM)
-- with strict payloads; dependencies use the existing relationships table.

CREATE TABLE "roadmap_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "changeReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roadmap_revisions_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_revisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "roadmap_revisions_entityId_version_key" ON "roadmap_revisions"("entityId", "version");
CREATE INDEX "roadmap_revisions_entityId_idx" ON "roadmap_revisions"("entityId");

CREATE TABLE "capacity_plans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'PERSON_DAYS',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "capacity_plans_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "capacity_plans_projectId_idx" ON "capacity_plans"("projectId");

CREATE TABLE "capacity_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "capacityPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,
    "periodStart" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" REAL NOT NULL DEFAULT 0,
    "itemId" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "capacity_entries_capacityPlanId_fkey" FOREIGN KEY ("capacityPlanId") REFERENCES "capacity_plans" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "capacity_entries_capacityPlanId_idx" ON "capacity_entries"("capacityPlanId");
CREATE INDEX "capacity_entries_userId_idx" ON "capacity_entries"("userId");
