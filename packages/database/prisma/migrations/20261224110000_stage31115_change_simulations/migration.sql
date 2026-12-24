-- Stage 3.11.15 (Wave C): isolated change simulations. Rows store
-- the hypothetical assumptions + computed schedule deltas only;
-- canonical roadmap state is never mutated by simulation.

CREATE TABLE "change_simulations" (
    "id" TEXT NOT NULL,
    "changeRequestId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "roadmapId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "assumptionsJson" TEXT NOT NULL DEFAULT '{}',
    "outputJson" TEXT NOT NULL,
    "canonicalUnchanged" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "change_simulations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "change_simulations_changeRequestId_fkey" FOREIGN KEY ("changeRequestId") REFERENCES "change_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "change_simulations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "change_simulations_changeRequestId_idx" ON "change_simulations"("changeRequestId");
CREATE INDEX "change_simulations_projectId_idx" ON "change_simulations"("projectId");
