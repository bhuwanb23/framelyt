-- Stage 3.5.6 + 3.5.7: source acquisition metadata/snapshots and evidence repository.

-- 3.5.6: traceable source metadata, extraction state, snapshot, version.
ALTER TABLE "research_sources" ADD COLUMN "originalUrl" TEXT;
ALTER TABLE "research_sources" ADD COLUMN "canonicalUrl" TEXT;
ALTER TABLE "research_sources" ADD COLUMN "contentType" TEXT;
ALTER TABLE "research_sources" ADD COLUMN "extractionStatus" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "research_sources" ADD COLUMN "sourceVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "research_sources" ADD COLUMN "snapshot" TEXT;
ALTER TABLE "research_sources" ADD COLUMN "knowledgeChunkCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "research_sources" ADD COLUMN "injectionFlagsJson" TEXT NOT NULL DEFAULT '[]';

-- 3.5.7: claims extracted from a source, separate from source material.
CREATE TABLE "research_claims" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "quote" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "origin" TEXT NOT NULL DEFAULT 'USER',
    "normalizedText" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_claims_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_claims_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "research_sources" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_claims_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_claims_sessionId_createdAt_idx" ON "research_claims"("sessionId", "createdAt");
CREATE INDEX "research_claims_sourceId_idx" ON "research_claims"("sourceId");
CREATE INDEX "research_claims_sessionId_normalizedText_idx" ON "research_claims"("sessionId", "normalizedText");

-- 3.5.7: append-only claim/evidence history for review.
CREATE TABLE "research_claim_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "claimId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "note" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_claim_history_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "research_claims" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "research_claim_history_claimId_createdAt_idx" ON "research_claim_history"("claimId", "createdAt");

-- 3.5.7: evidence rows can point at a specific claim and carry the excerpt used.
ALTER TABLE "research_evidence" ADD COLUMN "claimId" TEXT;
ALTER TABLE "research_evidence" ADD COLUMN "excerpt" TEXT;
DROP INDEX IF EXISTS "research_evidence_findingId_sourceId_key";
CREATE INDEX "research_evidence_findingId_idx" ON "research_evidence"("findingId");
CREATE INDEX "research_evidence_claimId_idx" ON "research_evidence"("claimId");
