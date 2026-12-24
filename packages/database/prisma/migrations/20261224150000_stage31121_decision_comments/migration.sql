-- Stage 3.11.21 (Wave I1): decision comments with @mentions.
-- mentionsJson holds resolved workspace-member user ids.

CREATE TABLE "decision_comments" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentionsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "decision_comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "decision_comments_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "decision_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "decision_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "decision_comments_decisionId_createdAt_idx"
    ON "decision_comments"("decisionId", "createdAt");

CREATE INDEX "decision_comments_projectId_idx" ON "decision_comments"("projectId");
