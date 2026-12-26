-- Stage 3.13.19 (Wave 19): presentation review comments.
-- Slide/element anchors are soft references (no FK) so comments
-- survive slide edits; parentId threads one level deep.
-- mentionsJson holds resolved workspace-member user ids.

CREATE TABLE "presentation_comments" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "slideId" TEXT,
    "elementId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentionsJson" TEXT NOT NULL DEFAULT '[]',
    "parentId" TEXT,
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "presentation_comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "presentation_comments_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "product_entities" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_comments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "presentation_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "presentation_comments_presentationId_createdAt_idx"
    ON "presentation_comments"("presentationId", "createdAt");

CREATE INDEX "presentation_comments_projectId_idx" ON "presentation_comments"("projectId");
