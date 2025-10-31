/*
  Warnings:

  - The primary key for the `depositors` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `executedBy` column on the `trades` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The primary key for the `users` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - Changed the type of `userTelegramId` on the `depositors` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `telegramId` on the `users` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- DropForeignKey
ALTER TABLE "public"."depositors" DROP CONSTRAINT "depositors_userTelegramId_fkey";

-- AlterTable
ALTER TABLE "depositors" DROP CONSTRAINT "depositors_pkey",
DROP COLUMN "userTelegramId",
ADD COLUMN     "userTelegramId" INTEGER NOT NULL,
ADD CONSTRAINT "depositors_pkey" PRIMARY KEY ("vaultId", "userTelegramId");

-- AlterTable
ALTER TABLE "trades" DROP COLUMN "executedBy",
ADD COLUMN     "executedBy" INTEGER;

-- AlterTable
ALTER TABLE "users" DROP CONSTRAINT "users_pkey",
DROP COLUMN "telegramId",
ADD COLUMN     "telegramId" INTEGER NOT NULL,
ADD CONSTRAINT "users_pkey" PRIMARY KEY ("telegramId");

-- AddForeignKey
ALTER TABLE "depositors" ADD CONSTRAINT "depositors_userTelegramId_fkey" FOREIGN KEY ("userTelegramId") REFERENCES "users"("telegramId") ON DELETE RESTRICT ON UPDATE CASCADE;
