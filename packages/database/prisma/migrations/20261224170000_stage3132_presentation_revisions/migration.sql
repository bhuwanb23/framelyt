-- Stage 3.13.2 (Wave 2): presentation revision snapshots.
-- Mirrors decision_revisions: one row per deck mutation version.

CREATE TABLE "presentation_revisions" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "changeReason" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "presentation_revisions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "presentation_revisions_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_revisions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "presentation_revisions_presentationId_version_key"
    ON "presentation_revisions"("presentationId", "version");

CREATE INDEX "presentation_revisions_projectId_idx" ON "presentation_revisions"("projectId");
