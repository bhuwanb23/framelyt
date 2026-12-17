-- 3.2.13: explicit provider selection persisted on agent runs.
ALTER TABLE "agent_runs" ADD COLUMN "provider" TEXT;
