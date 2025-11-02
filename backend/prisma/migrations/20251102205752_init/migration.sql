-- CreateTable
CREATE TABLE "users" (
    "telegramId" TEXT NOT NULL PRIMARY KEY,
    "telegramUsername" TEXT,
    "walletAddress" TEXT,
    "walletEncryptedPrivateKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActive" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "vaults" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "chatId" TEXT,
    "walletPubkey" TEXT NOT NULL,
    "walletEncryptedPrivateKey" TEXT NOT NULL,
    "traderTelegramIds" TEXT NOT NULL,
    "totalShares" BIGINT NOT NULL DEFAULT 0,
    "totalSolDeposited" BIGINT NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "depositors" (
    "vaultId" TEXT NOT NULL,
    "userTelegramId" TEXT NOT NULL,
    "sharesOwned" BIGINT NOT NULL DEFAULT 0,
    "solDeposited" BIGINT NOT NULL DEFAULT 0,
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("vaultId", "userTelegramId"),
    CONSTRAINT "depositors_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "depositors_userTelegramId_fkey" FOREIGN KEY ("userTelegramId") REFERENCES "users" ("telegramId") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "trades" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "vaultId" TEXT NOT NULL,
    "tradeType" TEXT,
    "fromToken" TEXT,
    "toToken" TEXT,
    "amount" BIGINT,
    "executedBy" TEXT,
    "executedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    CONSTRAINT "trades_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "trader_polls" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vaultId" TEXT NOT NULL,
    "targetUserTelegramId" TEXT NOT NULL,
    "pollType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" DATETIME NOT NULL,
    "createdBy" TEXT NOT NULL,
    CONSTRAINT "trader_polls_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "trader_votes" (
    "pollId" TEXT NOT NULL,
    "voterTelegramId" TEXT NOT NULL,
    "vote" TEXT NOT NULL,
    "votedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("pollId", "voterTelegramId"),
    CONSTRAINT "trader_votes_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "trader_polls" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "vaults_chatId_key" ON "vaults"("chatId");

-- CreateIndex
CREATE UNIQUE INDEX "vaults_walletPubkey_key" ON "vaults"("walletPubkey");
