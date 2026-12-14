-- CreateTable
CREATE TABLE "relationships" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "explanation" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "relationships_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "relationships_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "relationships_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "relationships_sourceId_idx" ON "relationships"("sourceId");

-- CreateIndex
CREATE INDEX "relationships_targetId_idx" ON "relationships"("targetId");

-- CreateIndex
CREATE UNIQUE INDEX "relationships_sourceId_targetId_type_key" ON "relationships"("sourceId", "targetId", "type");
