-- CreateTable: Stage 3.6.2 Canvas Studio metadata, 1:1 with artifacts.
-- Element-graph JSON stays in artifact_revisions (extend, don't duplicate).
CREATE TABLE "canvases" (
    "id" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "canvasType" TEXT NOT NULL DEFAULT 'FREEFORM',
    "rendererType" TEXT NOT NULL DEFAULT 'FREEFORM_SVG',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    CONSTRAINT "canvases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "canvases_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "canvases_artifactId_key" ON "canvases"("artifactId");

-- CreateIndex
CREATE INDEX "canvases_canvasType_idx" ON "canvases"("canvasType");
