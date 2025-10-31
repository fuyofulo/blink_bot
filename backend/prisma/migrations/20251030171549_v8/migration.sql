/*
  Warnings:

  - A unique constraint covering the columns `[chatId]` on the table `vaults` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "vaults" ADD COLUMN     "chatId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "vaults_chatId_key" ON "vaults"("chatId");
