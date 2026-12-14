-- CreateTable
CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "workspaceId" TEXT,
    "projectId" TEXT,
    "actorId" TEXT,
    "entityId" TEXT,
    "entityVersion" INTEGER,
    "correlationId" TEXT NOT NULL,
    "payloadSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "deliveredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outbox_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "outbox_events_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "outbox_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "consumed_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "consumer" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "processedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "consumed_events_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "outbox_events" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "outbox_events_state_createdAt_idx" ON "outbox_events"("state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "consumed_events_consumer_eventId_key" ON "consumed_events"("consumer", "eventId");
