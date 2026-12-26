-- Stage 3.12.15 (landed via origin merge without migration SQL):
-- graph-originated change proposals (approval workflow). Table was
-- missing from the migration chain; this creates it exactly as
-- declared in schema.prisma (GraphChangeProposal, no relations).

CREATE TABLE IF NOT EXISTS "graph_change_proposals" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "opsJson" TEXT NOT NULL DEFAULT '[]',
    "affectedJson" TEXT NOT NULL DEFAULT '[]',
    "baseVersionsJson" TEXT NOT NULL DEFAULT '{}',
    "proposedBy" TEXT NOT NULL,
    "decidedBy" TEXT,
    "decidedAt" DATETIME,
    "applyReportJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "graph_change_proposals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "graph_change_proposals_projectId_status_idx" ON "graph_change_proposals"("projectId", "status");
