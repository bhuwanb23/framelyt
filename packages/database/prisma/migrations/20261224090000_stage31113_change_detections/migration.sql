-- Stage 3.11.13 (Wave A2): deterministic change detections over recorded
-- entity revisions, with a review queue (OPEN/CONFIRMED/DISMISSED).

CREATE TABLE "change_detections" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "fromVersion" INTEGER,
    "toVersion" INTEGER,
    "materiality" TEXT NOT NULL,
    "category" TEXT,
    "fieldChangesJson" TEXT NOT NULL DEFAULT '[]',
    "relationshipDeltaJson" TEXT NOT NULL DEFAULT '{}',
    "reasonsJson" TEXT NOT NULL DEFAULT '[]',
    "aiClassificationJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "change_detections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "change_detections_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "change_detections_entityId_fromVersion_toVersion_key"
    ON "change_detections"("entityId", "fromVersion", "toVersion");

CREATE INDEX "change_detections_projectId_idx" ON "change_detections"("projectId");
CREATE INDEX "change_detections_entityId_idx" ON "change_detections"("entityId");
CREATE INDEX "change_detections_status_idx" ON "change_detections"("status");
