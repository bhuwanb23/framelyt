-- CreateTable
CREATE TABLE "collab_doc_updates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "room" TEXT NOT NULL,
    "update" BLOB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "collab_doc_updates_room_idx" ON "collab_doc_updates"("room");

