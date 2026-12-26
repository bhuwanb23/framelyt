-- Stage 3.13.20 (Wave 20): presentation export jobs.
-- Rendered artifacts live under PRESENTATION_EXPORT_DIR on disk;
-- this table tracks job state + idempotency per deck/version/format.

CREATE TABLE "presentation_exports" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "deckVersion" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "fileName" TEXT,
    "filePath" TEXT,
    "sizeBytes" INTEGER,
    "error" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "completedAt" DATETIME,

    CONSTRAINT "presentation_exports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "presentation_exports_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_exports_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_exports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "presentation_exports_presentationId_createdAt_idx"
    ON "presentation_exports"("presentationId", "createdAt");

CREATE INDEX "presentation_exports_projectId_idx" ON "presentation_exports"("projectId");

CREATE UNIQUE INDEX "presentation_exports_idempotencyKey_key"
    ON "presentation_exports"("idempotencyKey");
