-- Stage 3.13.21 (Wave 21): presentation share links.
-- Only SHA-256 hashes of tokens persist; plaintext returns once at creation.

CREATE TABLE "presentation_shares" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME,
    "revokedAt" DATETIME,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "presentation_shares_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "presentation_shares_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_shares_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_shares_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "presentation_shares_tokenHash_key"
    ON "presentation_shares"("tokenHash");

CREATE INDEX "presentation_shares_presentationId_idx"
    ON "presentation_shares"("presentationId");

CREATE INDEX "presentation_shares_projectId_idx" ON "presentation_shares"("projectId");
