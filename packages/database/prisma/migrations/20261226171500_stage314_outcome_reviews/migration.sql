-- Stage 3.14.18: outcome review classification inputs and limitations.

ALTER TABLE "analytics_outcome_reviews" ADD COLUMN "desiredDirection" TEXT;
ALTER TABLE "analytics_outcome_reviews" ADD COLUMN "targetValue" REAL;
ALTER TABLE "analytics_outcome_reviews" ADD COLUMN "targetDeltaPct" REAL;
ALTER TABLE "analytics_outcome_reviews" ADD COLUMN "limitationsJson" TEXT;
