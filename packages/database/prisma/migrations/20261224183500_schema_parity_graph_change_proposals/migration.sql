-- CreateTable
CREATE TABLE "graph_change_proposals" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_capacity_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "capacityPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,
    "periodStart" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" REAL NOT NULL DEFAULT 0,
    "itemId" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "capacity_entries_capacityPlanId_fkey" FOREIGN KEY ("capacityPlanId") REFERENCES "capacity_plans" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_capacity_entries" ("capacityPlanId", "createdAt", "createdById", "id", "itemId", "kind", "note", "periodStart", "role", "updatedAt", "userId", "value") SELECT "capacityPlanId", "createdAt", "createdById", "id", "itemId", "kind", "note", "periodStart", "role", "updatedAt", "userId", "value" FROM "capacity_entries";
DROP TABLE "capacity_entries";
ALTER TABLE "new_capacity_entries" RENAME TO "capacity_entries";
CREATE INDEX "capacity_entries_capacityPlanId_idx" ON "capacity_entries"("capacityPlanId");
CREATE INDEX "capacity_entries_userId_idx" ON "capacity_entries"("userId");
CREATE TABLE "new_capacity_plans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'PERSON_DAYS',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "capacity_plans_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_capacity_plans" ("createdAt", "createdById", "id", "name", "projectId", "unit", "updatedAt", "workspaceId") SELECT "createdAt", "createdById", "id", "name", "projectId", "unit", "updatedAt", "workspaceId" FROM "capacity_plans";
DROP TABLE "capacity_plans";
ALTER TABLE "new_capacity_plans" RENAME TO "capacity_plans";
CREATE INDEX "capacity_plans_projectId_idx" ON "capacity_plans"("projectId");
CREATE TABLE "new_concepts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "branchId" TEXT,
    "title" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "targetUsers" TEXT NOT NULL DEFAULT '',
    "solution" TEXT NOT NULL,
    "valueProposition" TEXT NOT NULL DEFAULT '',
    "capabilities" JSONB NOT NULL DEFAULT [],
    "differentiation" TEXT NOT NULL DEFAULT '',
    "evidence" JSONB NOT NULL DEFAULT [],
    "risks" JSONB NOT NULL DEFAULT [],
    "openQuestions" JSONB NOT NULL DEFAULT [],
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "convertedArtifactId" TEXT,
    "canvasArtifactId" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "concepts_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "concepts_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "idea_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_concepts" ("branchId", "canvasArtifactId", "capabilities", "convertedArtifactId", "createdAt", "createdById", "differentiation", "evidence", "id", "ideaId", "openQuestions", "problem", "projectId", "risks", "solution", "status", "targetUsers", "title", "updatedAt", "valueProposition", "version") SELECT "branchId", "canvasArtifactId", "capabilities", "convertedArtifactId", "createdAt", "createdById", "differentiation", "evidence", "id", "ideaId", "openQuestions", "problem", "projectId", "risks", "solution", "status", "targetUsers", "title", "updatedAt", "valueProposition", "version" FROM "concepts";
DROP TABLE "concepts";
ALTER TABLE "new_concepts" RENAME TO "concepts";
CREATE INDEX "concepts_ideaId_status_idx" ON "concepts"("ideaId", "status");
CREATE TABLE "new_evaluations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "criteria" JSONB NOT NULL DEFAULT [],
    "findings" JSONB NOT NULL DEFAULT [],
    "scores" JSONB NOT NULL DEFAULT [],
    "summary" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "evaluations_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_evaluations" ("conceptId", "createdAt", "createdById", "criteria", "findings", "id", "kind", "scores", "summary") SELECT "conceptId", "createdAt", "createdById", "criteria", "findings", "id", "kind", "scores", "summary" FROM "evaluations";
DROP TABLE "evaluations";
ALTER TABLE "new_evaluations" RENAME TO "evaluations";
CREATE INDEX "evaluations_conceptId_kind_idx" ON "evaluations"("conceptId", "kind");
CREATE TABLE "new_ideas" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rawDescription" TEXT NOT NULL,
    "problemArea" TEXT,
    "targetAudience" TEXT,
    "constraints" JSONB NOT NULL DEFAULT [],
    "clarifications" JSONB NOT NULL DEFAULT [],
    "status" TEXT NOT NULL DEFAULT 'RAW',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ideas_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ideas_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ideas" ("clarifications", "constraints", "createdAt", "createdById", "id", "problemArea", "projectId", "rawDescription", "status", "targetAudience", "title", "updatedAt", "version", "workspaceId") SELECT "clarifications", "constraints", "createdAt", "createdById", "id", "problemArea", "projectId", "rawDescription", "status", "targetAudience", "title", "updatedAt", "version", "workspaceId" FROM "ideas";
DROP TABLE "ideas";
ALTER TABLE "new_ideas" RENAME TO "ideas";
CREATE INDEX "ideas_projectId_status_idx" ON "ideas"("projectId", "status");
CREATE TABLE "new_ideation_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT,
    "conceptId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "mentions" JSONB NOT NULL DEFAULT [],
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_ideation_comments" ("authorId", "body", "conceptId", "createdAt", "id", "ideaId", "mentions", "parentId", "resolvedAt", "updatedAt") SELECT "authorId", "body", "conceptId", "createdAt", "id", "ideaId", "mentions", "parentId", "resolvedAt", "updatedAt" FROM "ideation_comments";
DROP TABLE "ideation_comments";
ALTER TABLE "new_ideation_comments" RENAME TO "ideation_comments";
CREATE INDEX "ideation_comments_ideaId_createdAt_idx" ON "ideation_comments"("ideaId", "createdAt");
CREATE INDEX "ideation_comments_conceptId_createdAt_idx" ON "ideation_comments"("conceptId", "createdAt");
CREATE TABLE "new_ideation_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectKind" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "ideaId" TEXT,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ideation_revisions_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ideation_revisions" ("createdAt", "createdById", "id", "ideaId", "snapshot", "subjectId", "subjectKind", "version") SELECT "createdAt", "createdById", "id", "ideaId", "snapshot", "subjectId", "subjectKind", "version" FROM "ideation_revisions";
DROP TABLE "ideation_revisions";
ALTER TABLE "new_ideation_revisions" RENAME TO "ideation_revisions";
CREATE INDEX "ideation_revisions_subjectKind_subjectId_version_idx" ON "ideation_revisions"("subjectKind", "subjectId", "version");
CREATE TABLE "new_projects" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "ownerId" TEXT NOT NULL,
    "archivedAt" DATETIME,
    "workspaceId" TEXT NOT NULL,
    "taskKeyCounter" INTEGER NOT NULL DEFAULT 0,
    "requirementSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "projects_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "projects_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_projects" ("archivedAt", "createdAt", "description", "id", "name", "ownerId", "status", "taskKeyCounter", "updatedAt", "workspaceId") SELECT "archivedAt", "createdAt", "description", "id", "name", "ownerId", "status", "taskKeyCounter", "updatedAt", "workspaceId" FROM "projects";
DROP TABLE "projects";
ALTER TABLE "new_projects" RENAME TO "projects";
CREATE INDEX "projects_workspaceId_idx" ON "projects"("workspaceId");
CREATE INDEX "projects_ownerId_idx" ON "projects"("ownerId");
CREATE TABLE "new_requirement_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentions" JSONB NOT NULL DEFAULT [],
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "requirement_comments_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "requirement_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_requirement_comments" ("authorId", "body", "createdAt", "entityId", "id", "mentions", "parentId", "projectId", "resolvedAt", "updatedAt") SELECT "authorId", "body", "createdAt", "entityId", "id", "mentions", "parentId", "projectId", "resolvedAt", "updatedAt" FROM "requirement_comments";
DROP TABLE "requirement_comments";
ALTER TABLE "new_requirement_comments" RENAME TO "requirement_comments";
CREATE INDEX "requirement_comments_entityId_createdAt_idx" ON "requirement_comments"("entityId", "createdAt");
CREATE INDEX "requirement_comments_projectId_idx" ON "requirement_comments"("projectId");
CREATE TABLE "new_research_evidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "findingId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "claimId" TEXT,
    "excerpt" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_evidence_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "research_findings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_evidence_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "research_sources" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_evidence_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "research_claims" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_research_evidence" ("claimId", "createdAt", "excerpt", "findingId", "id", "sourceId") SELECT "claimId", "createdAt", "excerpt", "findingId", "id", "sourceId" FROM "research_evidence";
DROP TABLE "research_evidence";
ALTER TABLE "new_research_evidence" RENAME TO "research_evidence";
CREATE INDEX "research_evidence_findingId_idx" ON "research_evidence"("findingId");
CREATE INDEX "research_evidence_sourceId_idx" ON "research_evidence"("sourceId");
CREATE INDEX "research_evidence_claimId_idx" ON "research_evidence"("claimId");
CREATE TABLE "new_research_monitors" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "capability" TEXT,
    "sourceIdsJson" TEXT NOT NULL DEFAULT '[]',
    "frequencyMinutes" INTEGER NOT NULL DEFAULT 1440,
    "budgetJson" TEXT NOT NULL DEFAULT '{}',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" DATETIME,
    "lastStatus" TEXT NOT NULL DEFAULT 'NEVER_CHECKED',
    "lastError" TEXT,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_monitors_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_monitors_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_research_monitors" ("budgetJson", "capability", "consecutiveFailures", "createdAt", "createdBy", "enabled", "frequencyMinutes", "id", "lastCheckedAt", "lastError", "lastStatus", "projectId", "sessionId", "sourceIdsJson", "topic", "updatedAt") SELECT "budgetJson", "capability", "consecutiveFailures", "createdAt", "createdBy", "enabled", "frequencyMinutes", "id", "lastCheckedAt", "lastError", "lastStatus", "projectId", "sessionId", "sourceIdsJson", "topic", "updatedAt" FROM "research_monitors";
DROP TABLE "research_monitors";
ALTER TABLE "new_research_monitors" RENAME TO "research_monitors";
CREATE INDEX "research_monitors_enabled_lastCheckedAt_idx" ON "research_monitors"("enabled", "lastCheckedAt");
CREATE INDEX "research_monitors_sessionId_idx" ON "research_monitors"("sessionId");
CREATE TABLE "new_research_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artifactId" TEXT,
    "reportJson" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "research_reports_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "research_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "research_reports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_research_reports" ("artifactId", "createdAt", "createdBy", "id", "reportJson", "sessionId", "title", "type", "updatedAt") SELECT "artifactId", "createdAt", "createdBy", "id", "reportJson", "sessionId", "title", "type", "updatedAt" FROM "research_reports";
DROP TABLE "research_reports";
ALTER TABLE "new_research_reports" RENAME TO "research_reports";
CREATE INDEX "research_reports_sessionId_type_createdAt_idx" ON "research_reports"("sessionId", "type", "createdAt");
CREATE TABLE "new_roadmap_approval_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_approval_requests_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_approval_requests_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_approval_requests" ("createdAt", "decidedAt", "decidedById", "decisionNote", "id", "note", "projectId", "requestedById", "roadmapId", "status", "updatedAt") SELECT "createdAt", "decidedAt", "decidedById", "decisionNote", "id", "note", "projectId", "requestedById", "roadmapId", "status", "updatedAt" FROM "roadmap_approval_requests";
DROP TABLE "roadmap_approval_requests";
ALTER TABLE "new_roadmap_approval_requests" RENAME TO "roadmap_approval_requests";
CREATE INDEX "roadmap_approval_requests_roadmapId_idx" ON "roadmap_approval_requests"("roadmapId");
CREATE INDEX "roadmap_approval_requests_projectId_idx" ON "roadmap_approval_requests"("projectId");
CREATE TABLE "new_roadmap_baselines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "snapshotJson" TEXT NOT NULL DEFAULT '{}',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_baselines_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_baselines_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_baselines" ("createdAt", "createdById", "id", "itemCount", "name", "projectId", "roadmapId", "snapshotJson", "status", "updatedAt") SELECT "createdAt", "createdById", "id", "itemCount", "name", "projectId", "roadmapId", "snapshotJson", "status", "updatedAt" FROM "roadmap_baselines";
DROP TABLE "roadmap_baselines";
ALTER TABLE "new_roadmap_baselines" RENAME TO "roadmap_baselines";
CREATE INDEX "roadmap_baselines_roadmapId_idx" ON "roadmap_baselines"("roadmapId");
CREATE INDEX "roadmap_baselines_projectId_idx" ON "roadmap_baselines"("projectId");
CREATE TABLE "new_roadmap_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "itemId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentionsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_comments_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_comments" ("authorId", "body", "createdAt", "id", "itemId", "mentionsJson", "parentId", "projectId", "resolvedAt", "roadmapId", "updatedAt") SELECT "authorId", "body", "createdAt", "id", "itemId", "mentionsJson", "parentId", "projectId", "resolvedAt", "roadmapId", "updatedAt" FROM "roadmap_comments";
DROP TABLE "roadmap_comments";
ALTER TABLE "new_roadmap_comments" RENAME TO "roadmap_comments";
CREATE INDEX "roadmap_comments_roadmapId_idx" ON "roadmap_comments"("roadmapId");
CREATE INDEX "roadmap_comments_projectId_idx" ON "roadmap_comments"("projectId");
CREATE INDEX "roadmap_comments_itemId_idx" ON "roadmap_comments"("itemId");
CREATE TABLE "new_roadmap_risks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "riskKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL DEFAULT '{}',
    "mitigation" TEXT,
    "ownerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "occurrenceCount" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_risks_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_risks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_risks" ("category", "createdAt", "evidenceJson", "firstSeenAt", "id", "lastSeenAt", "message", "mitigation", "occurrenceCount", "ownerId", "projectId", "riskKey", "roadmapId", "severity", "status", "title", "updatedAt") SELECT "category", "createdAt", "evidenceJson", "firstSeenAt", "id", "lastSeenAt", "message", "mitigation", "occurrenceCount", "ownerId", "projectId", "riskKey", "roadmapId", "severity", "status", "title", "updatedAt" FROM "roadmap_risks";
DROP TABLE "roadmap_risks";
ALTER TABLE "new_roadmap_risks" RENAME TO "roadmap_risks";
CREATE INDEX "roadmap_risks_roadmapId_idx" ON "roadmap_risks"("roadmapId");
CREATE INDEX "roadmap_risks_projectId_idx" ON "roadmap_risks"("projectId");
CREATE UNIQUE INDEX "roadmap_risks_roadmapId_riskKey_key" ON "roadmap_risks"("roadmapId", "riskKey");
CREATE TABLE "new_roadmap_saved_views" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "roadmapId" TEXT,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "viewType" TEXT NOT NULL,
    "filtersJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_saved_views_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_saved_views" ("createdAt", "filtersJson", "id", "name", "projectId", "roadmapId", "updatedAt", "userId", "viewType") SELECT "createdAt", "filtersJson", "id", "name", "projectId", "roadmapId", "updatedAt", "userId", "viewType" FROM "roadmap_saved_views";
DROP TABLE "roadmap_saved_views";
ALTER TABLE "new_roadmap_saved_views" RENAME TO "roadmap_saved_views";
CREATE INDEX "roadmap_saved_views_projectId_idx" ON "roadmap_saved_views"("projectId");
CREATE TABLE "new_roadmap_scenarios" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "assumptionsJson" TEXT NOT NULL DEFAULT '{}',
    "snapshotJson" TEXT NOT NULL DEFAULT '{}',
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_scenarios_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_scenarios_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_scenarios" ("assumptionsJson", "createdAt", "createdById", "description", "id", "name", "projectId", "roadmapId", "snapshotJson", "status", "updatedAt") SELECT "assumptionsJson", "createdAt", "createdById", "description", "id", "name", "projectId", "roadmapId", "snapshotJson", "status", "updatedAt" FROM "roadmap_scenarios";
DROP TABLE "roadmap_scenarios";
ALTER TABLE "new_roadmap_scenarios" RENAME TO "roadmap_scenarios";
CREATE INDEX "roadmap_scenarios_roadmapId_idx" ON "roadmap_scenarios"("roadmapId");
CREATE INDEX "roadmap_scenarios_projectId_idx" ON "roadmap_scenarios"("projectId");
CREATE TABLE "new_roadmap_shares" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roadmapId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME,
    "revokedAt" DATETIME,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_shares_roadmapId_fkey" FOREIGN KEY ("roadmapId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadmap_shares_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_shares" ("createdAt", "createdById", "expiresAt", "id", "projectId", "revokedAt", "roadmapId", "tokenHash", "updatedAt") SELECT "createdAt", "createdById", "expiresAt", "id", "projectId", "revokedAt", "roadmapId", "tokenHash", "updatedAt" FROM "roadmap_shares";
DROP TABLE "roadmap_shares";
ALTER TABLE "new_roadmap_shares" RENAME TO "roadmap_shares";
CREATE UNIQUE INDEX "roadmap_shares_tokenHash_key" ON "roadmap_shares"("tokenHash");
CREATE INDEX "roadmap_shares_roadmapId_idx" ON "roadmap_shares"("roadmapId");
CREATE INDEX "roadmap_shares_projectId_idx" ON "roadmap_shares"("projectId");
CREATE TABLE "new_roadmap_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definitionJson" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "roadmap_templates_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_roadmap_templates" ("createdAt", "createdById", "definitionJson", "id", "name", "projectId", "updatedAt", "workspaceId") SELECT "createdAt", "createdById", "definitionJson", "id", "name", "projectId", "updatedAt", "workspaceId" FROM "roadmap_templates";
DROP TABLE "roadmap_templates";
ALTER TABLE "new_roadmap_templates" RENAME TO "roadmap_templates";
CREATE INDEX "roadmap_templates_projectId_idx" ON "roadmap_templates"("projectId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "graph_change_proposals_projectId_status_idx" ON "graph_change_proposals"("projectId", "status");

