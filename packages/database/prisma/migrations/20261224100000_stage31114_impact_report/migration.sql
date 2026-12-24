-- Stage 3.11.14 (Wave B2): persist the full cross-studio impact
-- report alongside the frozen impactAssessment summary on change
-- requests.

ALTER TABLE "change_requests" ADD COLUMN "impactReportJson" TEXT;
