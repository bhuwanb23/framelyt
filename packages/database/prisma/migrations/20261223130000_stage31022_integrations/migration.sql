-- CreateTable
CREATE TABLE "integration_contracts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalProjectKey" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'NOT_CONNECTED',
    "fieldOwnershipJson" TEXT NOT NULL DEFAULT '{}',
    "lastSyncedRevision" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "integration_contracts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "integration_contracts_projectId_idx" ON "integration_contracts"("projectId");
