-- 3.2.14: async agent-run creation idempotency (unique per project).
ALTER TABLE "agent_runs" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "agent_runs_projectId_idempotencyKey_key" ON "agent_runs"("projectId", "idempotencyKey");
