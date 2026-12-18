-- AlterTable: lean research branches (3.5.20). Duplicate-backed session
-- clones point at their parent; no merge in this stage.
ALTER TABLE "research_sessions" ADD COLUMN "parentSessionId" TEXT REFERENCES "research_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "research_sessions_parentSessionId_idx" ON "research_sessions"("parentSessionId");
