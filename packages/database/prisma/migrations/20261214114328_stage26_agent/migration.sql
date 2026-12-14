-- CreateTable
CREATE TABLE "agent_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'CREATED',
    "prompt" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT 'caller-steps',
    "toolCallCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "resultJson" TEXT NOT NULL DEFAULT 'null',
    "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "agent_runs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "agent_runs_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "agent_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "tool" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ok',
    "message" TEXT NOT NULL DEFAULT '',
    "inputJson" TEXT,
    "outputJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_events_runId_fkey" FOREIGN KEY ("runId") REFERENCES "agent_runs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "agent_runs_projectId_createdAt_idx" ON "agent_runs"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "agent_events_runId_seq_idx" ON "agent_events"("runId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "agent_events_runId_seq_key" ON "agent_events"("runId", "seq");
