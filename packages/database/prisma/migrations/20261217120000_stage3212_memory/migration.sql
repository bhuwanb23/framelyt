-- 3.2.12: per-conversation summarized memory (non-authoritative).
CREATE TABLE "chat_conversation_memories" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "summaryText" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'extractive',
    "coveredFromMessageId" TEXT,
    "coveredThroughMessageId" TEXT,
    "coveredMessageCount" INTEGER NOT NULL DEFAULT 0,
    "tokenEstimate" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "chat_conversation_memories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chat_conversation_memories_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "chat_conversation_memories_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "chat_conversation_memories_conversationId_key" ON "chat_conversation_memories"("conversationId");
CREATE INDEX "chat_conversation_memories_projectId_idx" ON "chat_conversation_memories"("projectId");
