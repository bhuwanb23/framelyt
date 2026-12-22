-- CreateTable (3.6.19: persisted AI critique reports)
CREATE TABLE "canvas_quality_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "canvasId" TEXT NOT NULL,
    "findingsJson" TEXT NOT NULL DEFAULT '[]',
    "resolvedJson" TEXT NOT NULL DEFAULT '[]',
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "canvas_quality_reports_canvasId_fkey" FOREIGN KEY ("canvasId") REFERENCES "canvases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "canvas_quality_reports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "canvas_quality_reports_canvasId_createdAt_idx" ON "canvas_quality_reports"("canvasId", "createdAt");
