-- Stage 3.5.8: Research Agent Runtime checkpoints.
-- Additive only: run stop-reason column + durable per-step checkpoint rows.
-- Existing sessions/plans/runs/sources/claims/findings are untouched.

ALTER TABLE "research_runs" ADD COLUMN "stopReason" TEXT;

CREATE TABLE "research_run_steps" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "detailJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "research_run_steps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "research_run_steps_runId_fkey" FOREIGN KEY ("runId") REFERENCES "research_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "research_run_steps_runId_seq_key" ON "research_run_steps"("runId", "seq");
CREATE INDEX "research_run_steps_runId_seq_idx" ON "research_run_steps"("runId", "seq");
