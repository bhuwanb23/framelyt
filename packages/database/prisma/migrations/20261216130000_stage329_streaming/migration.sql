-- 3.2.9: chat streaming events + send idempotency keys.
ALTER TABLE "chat_messages" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "chat_messages_idempotencyKey_key" ON "chat_messages"("idempotencyKey");

CREATE TABLE "chat_stream_events" (
    "id" TEXT NOT NULL,
    "streamKey" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT,
    "runId" TEXT,
    "seq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chat_stream_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "chat_stream_events_streamKey_seq_key" ON "chat_stream_events"("streamKey", "seq");
CREATE INDEX "chat_stream_events_streamKey_createdAt_idx" ON "chat_stream_events"("streamKey", "createdAt");
