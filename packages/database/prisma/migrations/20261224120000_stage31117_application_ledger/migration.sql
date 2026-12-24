-- Stage 3.11.17 (Wave E1): durable change-application ledger.
-- Applications dedupe by idempotencyKey; operation results are
-- checkpointed before execution with UNIQUE(applicationId,
-- operationIndex) so each operation applies at most once in effect.

CREATE TABLE "change_applications" (
    "id" TEXT NOT NULL,
    "changeRequestId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "idempotencyKey" TEXT NOT NULL,
    "checkpointIndex" INTEGER NOT NULL DEFAULT 0,
    "totalOperations" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "change_applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "change_applications_changeRequestId_fkey" FOREIGN KEY ("changeRequestId") REFERENCES "change_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "change_applications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "change_applications_idempotencyKey_key" ON "change_applications"("idempotencyKey");
CREATE INDEX "change_applications_changeRequestId_idx" ON "change_applications"("changeRequestId");
CREATE INDEX "change_applications_projectId_idx" ON "change_applications"("projectId");

CREATE TABLE "change_operation_results" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "operationIndex" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "targetEntityId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expectedVersion" INTEGER,
    "appliedVersion" INTEGER,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "change_operation_results_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "change_operation_results_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "change_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "change_operation_results_applicationId_operationIndex_key"
    ON "change_operation_results"("applicationId", "operationIndex");

CREATE INDEX "change_operation_results_applicationId_idx" ON "change_operation_results"("applicationId");
