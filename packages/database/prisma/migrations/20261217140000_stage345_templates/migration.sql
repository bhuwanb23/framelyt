-- 3.4.5: reusable document templates. workspaceId NULL = built-in seed;
-- sections/variables are JSON text (SQLite has no Json type).
CREATE TABLE "document_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'CUSTOM',
    "description" TEXT NOT NULL DEFAULT '',
    "sections" TEXT NOT NULL,
    "variables" TEXT NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "isBuiltIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "document_templates_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "document_templates_workspaceId_idx" ON "document_templates"("workspaceId");
