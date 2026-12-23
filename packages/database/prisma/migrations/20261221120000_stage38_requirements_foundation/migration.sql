-- Stage 3.8.2: Requirements foundation.
-- Canonical requirements stay in product_entities (type = 'REQUIREMENT');
-- this migration adds the per-project REQ-key counter and the immutable
-- history tables (revisions, baselines, reviews).

ALTER TABLE "projects" ADD COLUMN "requirementSeq" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "requirement_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "changeReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "requirement_revisions_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_revisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "requirement_revisions_entityId_version_key" ON "requirement_revisions"("entityId", "version");
CREATE INDEX "requirement_revisions_entityId_idx" ON "requirement_revisions"("entityId");

CREATE TABLE "requirement_baselines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_baselines_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_baselines_projectId_idx" ON "requirement_baselines"("projectId");

CREATE TABLE "requirement_baseline_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "baselineId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "reqKey" TEXT NOT NULL,
    "entityVersion" INTEGER NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "requirement_baseline_items_baselineId_fkey" FOREIGN KEY ("baselineId") REFERENCES "requirement_baselines"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "requirement_baseline_items_baselineId_entityId_key" ON "requirement_baseline_items"("baselineId", "entityId");
CREATE INDEX "requirement_baseline_items_baselineId_idx" ON "requirement_baseline_items"("baselineId");

CREATE TABLE "requirement_reviews" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "rationale" TEXT,
    "reviewerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "requirement_reviews_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_reviews_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_reviews_entityId_idx" ON "requirement_reviews"("entityId");

-- Backfill legacy REQUIREMENT rows (created before 3.8, e.g. by 3.7.16
-- conversion): stable REQ keys in creation order, lifecycle mapped from the
-- entity status column, default type FUNCTIONAL.
UPDATE "product_entities"
SET "payloadJson" = json_set(
        json_set(
            json_set(
                "payloadJson",
                '$.key',
                'REQ-' || printf('%03d', (
                    SELECT COUNT(*) FROM "product_entities" e2
                    WHERE e2."projectId" = "product_entities"."projectId"
                      AND e2."type" = 'REQUIREMENT'
                      AND (e2."createdAt" < "product_entities"."createdAt"
                           OR (e2."createdAt" = "product_entities"."createdAt"
                               AND e2."rowid" <= "product_entities"."rowid"))
                ))
            ),
            '$.lifecycle',
            CASE "status" WHEN 'ACTIVE' THEN 'APPROVED' WHEN 'ARCHIVED' THEN 'ARCHIVED' ELSE 'DRAFT' END
        ),
        '$.reqType', 'FUNCTIONAL'
    )
WHERE "type" = 'REQUIREMENT';

-- Sync the per-project counters with the backfilled key space.
UPDATE "projects"
SET "requirementSeq" = (
    SELECT COUNT(*) FROM "product_entities"
    WHERE "projectId" = "projects"."id" AND "type" = 'REQUIREMENT'
);
