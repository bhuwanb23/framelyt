-- Stage 3.11.19 (Wave G): conflict, drift & staleness findings queue.
-- Deterministic detectors persist findings here; detection NEVER
-- rewrites the flagged artifacts. Unique (projectId, signature)
-- makes rescans idempotent and prevents resurrecting RESOLVED rows.

CREATE TABLE "drift_findings" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "signature" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "entityIdsJson" TEXT NOT NULL DEFAULT '[]',
    "decisionIdsJson" TEXT NOT NULL DEFAULT '[]',
    "detailJson" TEXT NOT NULL DEFAULT '{}',
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "resolvedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "drift_findings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "drift_findings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "drift_findings_projectId_signature_key"
    ON "drift_findings"("projectId", "signature");

CREATE INDEX "drift_findings_projectId_idx" ON "drift_findings"("projectId");
CREATE INDEX "drift_findings_status_idx" ON "drift_findings"("status");
