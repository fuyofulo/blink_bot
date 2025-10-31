/*
  Warnings:

  - You are about to drop the `Users` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropTable
DROP TABLE "public"."Users";

-- CreateTable
CREATE TABLE "users" (
    "telegramId" TEXT NOT NULL,
    "telegramUsername" TEXT,
    "walletAddress" TEXT,
    "walletEncryptedPrivateKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActive" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("telegramId")
);

-- CreateTable
CREATE TABLE "vaults" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "walletPubkey" TEXT NOT NULL,
    "walletEncryptedPrivateKey" TEXT NOT NULL,
    "traderTelegramIds" TEXT NOT NULL,
    "totalShares" BIGINT NOT NULL DEFAULT 0,
    "totalSolDeposited" BIGINT NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vaults_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "depositors" (
    "vaultId" TEXT NOT NULL,
    "userTelegramId" TEXT NOT NULL,
    "sharesOwned" BIGINT NOT NULL DEFAULT 0,
    "solDeposited" BIGINT NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "depositors_pkey" PRIMARY KEY ("vaultId","userTelegramId")
);

-- CreateTable
CREATE TABLE "trades" (
    "id" SERIAL NOT NULL,
    "vaultId" TEXT NOT NULL,
    "tradeType" TEXT,
    "fromToken" TEXT,
    "toToken" TEXT,
    "amount" BIGINT,
    "executedBy" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vaults_walletPubkey_key" ON "vaults"("walletPubkey");

-- AddForeignKey
ALTER TABLE "depositors" ADD CONSTRAINT "depositors_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "depositors" ADD CONSTRAINT "depositors_userTelegramId_fkey" FOREIGN KEY ("userTelegramId") REFERENCES "users"("telegramId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;
