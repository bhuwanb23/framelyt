-- Stage 3.8 Wave G: collaboration (comments), requirement branches
-- (named alternative scope sets over canonical requirements), and
-- per-user saved navigator filters.

CREATE TABLE "requirement_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentions" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_comments_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_comments_entityId_createdAt_idx" ON "requirement_comments"("entityId", "createdAt");
CREATE INDEX "requirement_comments_projectId_idx" ON "requirement_comments"("projectId");

CREATE TABLE "requirement_branches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_branches_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_branches_projectId_idx" ON "requirement_branches"("projectId");

CREATE TABLE "requirement_branch_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "branchId" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "scopeOverride" TEXT,
    "priorityOverride" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_branch_items_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "requirement_branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_branch_items_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "product_entities"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_branch_items_branchId_idx" ON "requirement_branch_items"("branchId");
CREATE UNIQUE INDEX "requirement_branch_items_branchId_requirementId_key" ON "requirement_branch_items"("branchId", "requirementId");

CREATE TABLE "requirement_saved_filters" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "search" TEXT,
    "lifecycle" TEXT,
    "scope" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_saved_filters_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "requirement_saved_filters_projectId_userId_idx" ON "requirement_saved_filters"("projectId", "userId");
