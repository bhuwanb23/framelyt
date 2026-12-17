-- 3.2.12: deletion tombstone for conversation memory (recent-only until refresh).
ALTER TABLE "chat_conversation_memories" ADD COLUMN "suppressed" BOOLEAN NOT NULL DEFAULT 0;
