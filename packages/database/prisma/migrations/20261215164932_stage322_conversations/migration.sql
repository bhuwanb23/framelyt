-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_chat_conversations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'ASK',
    "archivedAt" DATETIME,
    "parentId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "chat_conversations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "chat_conversations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "chat_conversations" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "chat_conversations_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_chat_conversations" ("createdAt", "createdBy", "id", "projectId", "title", "updatedAt", "workspaceId") SELECT "createdAt", "createdBy", "id", "projectId", "title", "updatedAt", "workspaceId" FROM "chat_conversations";
DROP TABLE "chat_conversations";
ALTER TABLE "new_chat_conversations" RENAME TO "chat_conversations";
CREATE INDEX "chat_conversations_projectId_updatedAt_idx" ON "chat_conversations"("projectId", "updatedAt");
CREATE INDEX "chat_conversations_projectId_archivedAt_idx" ON "chat_conversations"("projectId", "archivedAt");
CREATE TABLE "new_chat_messages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "runId" TEXT,
    "sourcesJson" TEXT NOT NULL DEFAULT '[]',
    "planJson" TEXT,
    "planStatus" TEXT,
    "uncertainty" TEXT NOT NULL DEFAULT 'high',
    "blocksJson" TEXT NOT NULL DEFAULT '[]',
    "toolCallsJson" TEXT NOT NULL DEFAULT '[]',
    "metadataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "chat_conversations" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_chat_messages" ("content", "conversationId", "createdAt", "id", "mode", "planJson", "planStatus", "role", "runId", "sourcesJson", "uncertainty") SELECT "content", "conversationId", "createdAt", "id", "mode", "planJson", "planStatus", "role", "runId", "sourcesJson", "uncertainty" FROM "chat_messages";
DROP TABLE "chat_messages";
ALTER TABLE "new_chat_messages" RENAME TO "chat_messages";
CREATE INDEX "chat_messages_conversationId_createdAt_idx" ON "chat_messages"("conversationId", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
