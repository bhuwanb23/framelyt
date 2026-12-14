-- CreateTable
CREATE TABLE "staged_changes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EDIT_ARTIFACT',
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "baseVersion" INTEGER NOT NULL,
    "preview" TEXT NOT NULL DEFAULT '',
    "proposedContent" TEXT NOT NULL DEFAULT '',
    "proposedBy" TEXT NOT NULL,
    "decidedBy" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "staged_changes_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staged_changes_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staged_changes_proposedBy_fkey" FOREIGN KEY ("proposedBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staged_changes_decidedBy_fkey" FOREIGN KEY ("decidedBy") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "staged_changes_projectId_state_idx" ON "staged_changes"("projectId", "state");
