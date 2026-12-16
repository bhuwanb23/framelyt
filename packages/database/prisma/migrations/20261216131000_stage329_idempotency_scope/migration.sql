-- 3.2.9 fix: scope idempotency keys per conversation instead of globally.
DROP INDEX IF EXISTS "chat_messages_idempotencyKey_key";
CREATE UNIQUE INDEX "chat_messages_conversationId_idempotencyKey_key" ON "chat_messages"("conversationId", "idempotencyKey");
