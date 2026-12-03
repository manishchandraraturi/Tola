-- CreateTable
CREATE TABLE "KarigarLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jewellerId" TEXT NOT NULL,
    "karigarId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KarigarLink_jewellerId_fkey" FOREIGN KEY ("jewellerId") REFERENCES "Jeweller" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "KarigarLink_karigarId_fkey" FOREIGN KEY ("karigarId") REFERENCES "Karigar" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "KarigarLink_jewellerId_karigarId_key" ON "KarigarLink"("jewellerId", "karigarId");

-- P10-03 backfill: an existing slip already proves that pair worked together,
-- so link every historical (jeweller, karigar) pair instead of leaving it
-- unowned. INSERT OR IGNORE keeps this safe to re-run.
INSERT OR IGNORE INTO "KarigarLink" ("id", "jewellerId", "karigarId", "createdAt")
SELECT lower(hex(randomblob(12))), "jewellerId", "karigarId", CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT "jewellerId", "karigarId" FROM "Slip" WHERE "jewellerId" IS NOT NULL
);
