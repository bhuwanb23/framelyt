-- Stage 3.14.19: structured learning record fields (hypothesis→review).

ALTER TABLE "product_learnings" ADD COLUMN "hypothesis" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "expectedOutcome" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "observedResult" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "interpretation" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "limitations" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "confidence" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "reviewerId" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "reviewDueAt" DATETIME;
ALTER TABLE "product_learnings" ADD COLUMN "outcomeReviewId" TEXT;
ALTER TABLE "product_learnings" ADD COLUMN "experimentId" TEXT;
