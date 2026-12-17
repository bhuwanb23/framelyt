-- Stage 3.4.13: store structured edit ops on staged changes so reviewers
-- can accept individual changes (partial apply) instead of all-or-nothing.
ALTER TABLE "staged_changes" ADD COLUMN "opsJson" TEXT;
