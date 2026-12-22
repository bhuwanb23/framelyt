-- CreateTable (3.7.2: AI Ideation & Innovation Studio — dedicated tables)
CREATE TABLE "ideas" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rawDescription" TEXT NOT NULL,
    "problemArea" TEXT,
    "targetAudience" TEXT,
    "constraints" TEXT NOT NULL DEFAULT '[]',
    "clarifications" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'RAW',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ideas_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ideas_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "idea_branches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "idea_branches_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "concepts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "branchId" TEXT,
    "title" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "targetUsers" TEXT NOT NULL DEFAULT '',
    "solution" TEXT NOT NULL,
    "valueProposition" TEXT NOT NULL DEFAULT '',
    "capabilities" TEXT NOT NULL DEFAULT '[]',
    "differentiation" TEXT NOT NULL DEFAULT '',
    "evidence" TEXT NOT NULL DEFAULT '[]',
    "risks" TEXT NOT NULL DEFAULT '[]',
    "openQuestions" TEXT NOT NULL DEFAULT '[]',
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

CREATE TABLE "concept_variants" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "positioning" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "promotedConceptId" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "concept_variants_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "assumptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT,
    "ideaId" TEXT,
    "statement" TEXT NOT NULL,
    "category" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "assumptions_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "hypotheses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "successMetric" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "hypotheses_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "evaluations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "criteria" TEXT NOT NULL DEFAULT '[]',
    "findings" TEXT NOT NULL DEFAULT '[]',
    "scores" TEXT NOT NULL DEFAULT '[]',
    "summary" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "evaluations_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "experiments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "hypothesisId" TEXT,
    "title" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "successMetric" TEXT NOT NULL,
    "effort" TEXT NOT NULL DEFAULT '',
    "risk" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "learning" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "experiments_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "experiments_hypothesisId_fkey" FOREIGN KEY ("hypothesisId") REFERENCES "hypotheses" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "concept_decisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conceptId" TEXT NOT NULL,
    "ideaId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "decidedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "concept_decisions_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "concepts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ideation_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subjectKind" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "ideaId" TEXT,
    "version" INTEGER NOT NULL,
    "snapshot" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ideation_revisions_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ideation_comments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT,
    "conceptId" TEXT,
    "parentId" TEXT,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "mentions" TEXT NOT NULL DEFAULT '[]',
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "ideas_projectId_status_idx" ON "ideas"("projectId", "status");
CREATE INDEX "concepts_ideaId_status_idx" ON "concepts"("ideaId", "status");
CREATE INDEX "idea_branches_ideaId_idx" ON "idea_branches"("ideaId");
CREATE INDEX "concept_variants_conceptId_idx" ON "concept_variants"("conceptId");
CREATE INDEX "assumptions_conceptId_idx" ON "assumptions"("conceptId");
CREATE INDEX "assumptions_ideaId_idx" ON "assumptions"("ideaId");
CREATE INDEX "hypotheses_conceptId_idx" ON "hypotheses"("conceptId");
CREATE INDEX "evaluations_conceptId_kind_idx" ON "evaluations"("conceptId", "kind");
CREATE INDEX "experiments_conceptId_idx" ON "experiments"("conceptId");
CREATE INDEX "concept_decisions_conceptId_idx" ON "concept_decisions"("conceptId");
CREATE INDEX "concept_decisions_ideaId_idx" ON "concept_decisions"("ideaId");
CREATE INDEX "ideation_revisions_subjectKind_subjectId_version_idx" ON "ideation_revisions"("subjectKind", "subjectId", "version");
CREATE INDEX "ideation_comments_ideaId_createdAt_idx" ON "ideation_comments"("ideaId", "createdAt");
CREATE INDEX "ideation_comments_conceptId_createdAt_idx" ON "ideation_comments"("conceptId", "createdAt");
