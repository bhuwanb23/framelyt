-- Stage 3.8 Wave C: persisted requirement analyses (quality findings and
-- duplicate/conflict scan results). resultJson carries the findings/pairs
-- including per-item resolution state.

CREATE TABLE "requirement_analyses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "resultJson" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "requirement_analyses_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_analyses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_analyses_projectId_kind_createdAt_idx" ON "requirement_analyses"("projectId", "kind", "createdAt");
