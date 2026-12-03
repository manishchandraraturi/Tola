-- CreateTable
CREATE TABLE "Karigar" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "speciality" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "upiId" TEXT,
    "pinHash" TEXT,
    "pinSalt" TEXT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "passportToken" TEXT,
    "passportEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Slip" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "weightGrams" REAL NOT NULL,
    "purity" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "isWedding" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "source" TEXT NOT NULL DEFAULT 'typed',
    "dueDate" DATETIME NOT NULL,
    "wastageAgreedPct" REAL NOT NULL,
    "pieceWeightGrams" REAL,
    "scrapWeightGrams" REAL,
    "wastageActualPct" REAL,
    "jewellerId" TEXT,
    "fairFlag" TEXT,
    "disputed" BOOLEAN NOT NULL DEFAULT false,
    "disputeNote" TEXT,
    "disputeOpenedBy" TEXT,
    "wastageProposedPct" REAL,
    "wastageProposalStatus" TEXT,
    "wastageProposalNote" TEXT,
    "wastageProposedAt" DATETIME,
    "jewellerApproved" BOOLEAN NOT NULL DEFAULT false,
    "karigarApproved" BOOLEAN NOT NULL DEFAULT false,
    "makingCharges" REAL,
    "labourRatePerGram" REAL NOT NULL DEFAULT 380,
    "paidAt" DATETIME,
    "payDueAt" DATETIME,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "publicToken" TEXT,
    "publicTokenRevokedAt" DATETIME,
    "refinerToken" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "karigarId" TEXT NOT NULL,
    "returnedAt" DATETIME,
    "jewellerApprovedAt" DATETIME,
    "karigarApprovedAt" DATETIME,
    "settledAt" DATETIME,
    CONSTRAINT "Slip_jewellerId_fkey" FOREIGN KEY ("jewellerId") REFERENCES "Jeweller" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Slip_karigarId_fkey" FOREIGN KEY ("karigarId") REFERENCES "Karigar" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SlipPhoto" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slipId" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "weightGrams" REAL NOT NULL,
    "confidence" REAL NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SlipPhoto_slipId_fkey" FOREIGN KEY ("slipId") REFERENCES "Slip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ScrapLot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slipId" TEXT NOT NULL,
    "recoveredG" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "acknowledgedAt" DATETIME,
    "acknowledgedProof" TEXT,
    "refinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refinerProof" TEXT,
    CONSTRAINT "ScrapLot_slipId_fkey" FOREIGN KEY ("slipId") REFERENCES "Slip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WastageBenchmark" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyword" TEXT NOT NULL,
    "minPct" REAL NOT NULL,
    "maxPct" REAL NOT NULL,
    "avgPct" REAL NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'Trade benchmark (demo assumption)',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DisputeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slipId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DisputeEvent_slipId_fkey" FOREIGN KEY ("slipId") REFERENCES "Slip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Jeweller" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL DEFAULT 'Sri Lakshmi Jewellers',
    "city" TEXT NOT NULL DEFAULT 'Bengaluru',
    "pinHash" TEXT NOT NULL,
    "pinSalt" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seq" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "prevHash" TEXT,
    "actor" TEXT NOT NULL,
    "proof" TEXT,
    "hashVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "slipId" TEXT,
    CONSTRAINT "LedgerEntry_slipId_fkey" FOREIGN KEY ("slipId") REFERENCES "Slip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slipId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'UPI',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "upiRef" TEXT,
    "paidConfirmedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_slipId_fkey" FOREIGN KEY ("slipId") REFERENCES "Slip" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actor" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "targetId" TEXT,
    "codeHash" TEXT NOT NULL,
    "salt" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AlertLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slipId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "IdempotencyKey" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ip" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "channel" TEXT NOT NULL DEFAULT 'DEMO_SMS',
    "recipient" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jewellerId" TEXT,
    "agent" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "decision" TEXT,
    "provider" TEXT NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Karigar_passportToken_key" ON "Karigar"("passportToken");

-- CreateIndex
CREATE UNIQUE INDEX "Slip_number_key" ON "Slip"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Slip_publicToken_key" ON "Slip"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "Slip_refinerToken_key" ON "Slip"("refinerToken");

-- CreateIndex
CREATE INDEX "SlipPhoto_slipId_idx" ON "SlipPhoto"("slipId");

-- CreateIndex
CREATE INDEX "ScrapLot_slipId_idx" ON "ScrapLot"("slipId");

-- CreateIndex
CREATE UNIQUE INDEX "WastageBenchmark_keyword_key" ON "WastageBenchmark"("keyword");

-- CreateIndex
CREATE INDEX "DisputeEvent_slipId_idx" ON "DisputeEvent"("slipId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_seq_key" ON "LedgerEntry"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_slipId_key" ON "Payment"("slipId");

-- CreateIndex
CREATE UNIQUE INDEX "AlertLog_slipId_level_day_key" ON "AlertLog"("slipId", "level", "day");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyKey_key_key" ON "IdempotencyKey"("key");

-- CreateIndex
CREATE INDEX "LoginAttempt_ip_createdAt_idx" ON "LoginAttempt"("ip", "createdAt");
