-- Stage 3.11.20 (Wave H): decisions agent invocation log.
-- Every tool call (including mode-rejected ones) is recorded here;
-- agents can draft/propose but can never approve or apply.

CREATE TABLE "decisions_agent_calls" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "inputJson" TEXT NOT NULL DEFAULT '{}',
    "outputJson" TEXT NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "decisions_agent_calls_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "decisions_agent_calls_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "decisions_agent_calls_projectId_createdAt_idx"
    ON "decisions_agent_calls"("projectId", "createdAt");
