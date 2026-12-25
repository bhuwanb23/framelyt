-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "dedupeKey" TEXT;
ALTER TABLE "notifications" ADD COLUMN "deepLink" TEXT;
ALTER TABLE "notifications" ADD COLUMN "deliverAfter" DATETIME;
ALTER TABLE "notifications" ADD COLUMN "groupKey" TEXT;

-- CreateTable
CREATE TABLE "collaboration_preferences" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "prefsJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "collaboration_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collaboration_preferences_userId_key" ON "collaboration_preferences"("userId");

-- CreateIndex
CREATE INDEX "notifications_userId_workspaceId_readAt_idx" ON "notifications"("userId", "workspaceId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_userId_dedupeKey_key" ON "notifications"("userId", "dedupeKey");
