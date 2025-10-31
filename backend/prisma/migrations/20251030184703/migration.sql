/*
  Warnings:

  - The primary key for the `depositors` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `users` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- DropForeignKey
ALTER TABLE "public"."depositors" DROP CONSTRAINT "depositors_userTelegramId_fkey";

-- AlterTable
ALTER TABLE "depositors" DROP CONSTRAINT "depositors_pkey",
ALTER COLUMN "userTelegramId" SET DATA TYPE TEXT,
ADD CONSTRAINT "depositors_pkey" PRIMARY KEY ("vaultId", "userTelegramId");

-- AlterTable
ALTER TABLE "trades" ALTER COLUMN "executedBy" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "users" DROP CONSTRAINT "users_pkey",
ALTER COLUMN "telegramId" SET DATA TYPE TEXT,
ADD CONSTRAINT "users_pkey" PRIMARY KEY ("telegramId");

-- AddForeignKey
ALTER TABLE "depositors" ADD CONSTRAINT "depositors_userTelegramId_fkey" FOREIGN KEY ("userTelegramId") REFERENCES "users"("telegramId") ON DELETE RESTRICT ON UPDATE CASCADE;
