-- Stage 2 final check: link audit rows to a workspace for safe reads.
ALTER TABLE "audit_events" ADD COLUMN "workspaceId" TEXT;
CREATE INDEX "audit_events_workspaceId_createdAt_idx" ON "audit_events"("workspaceId", "createdAt");
