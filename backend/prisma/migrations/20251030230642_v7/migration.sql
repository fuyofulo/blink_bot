-- CreateEnum
CREATE TYPE "PollType" AS ENUM ('ADD_TRADER', 'REMOVE_TRADER');

-- CreateEnum
CREATE TYPE "PollStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "VoteType" AS ENUM ('YES', 'NO');

-- CreateTable
CREATE TABLE "trader_polls" (
    "id" TEXT NOT NULL,
    "vaultId" TEXT NOT NULL,
    "targetUserTelegramId" TEXT NOT NULL,
    "pollType" "PollType" NOT NULL,
    "status" "PollStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "trader_polls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trader_votes" (
    "pollId" TEXT NOT NULL,
    "voterTelegramId" TEXT NOT NULL,
    "vote" "VoteType" NOT NULL,
    "votedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trader_votes_pkey" PRIMARY KEY ("pollId","voterTelegramId")
);

-- AddForeignKey
ALTER TABLE "trader_polls" ADD CONSTRAINT "trader_polls_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trader_votes" ADD CONSTRAINT "trader_votes_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "trader_polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;
