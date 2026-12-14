-- CreateTable
CREATE TABLE "change_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subject" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "versionFrom" INTEGER,
    "versionTo" INTEGER,
    "fieldsJson" TEXT NOT NULL DEFAULT '[]',
    "textDiffJson" TEXT,
    "actorId" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "change_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "change_records_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "change_records_projectId_createdAt_idx" ON "change_records"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "change_records_subject_subjectId_idx" ON "change_records"("subject", "subjectId");
