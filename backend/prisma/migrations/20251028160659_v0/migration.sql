-- CreateTable
CREATE TABLE "Users" (
    "id" TEXT NOT NULL,
    "tgId" INTEGER NOT NULL,
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,

    CONSTRAINT "Users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Users_tgId_key" ON "Users"("tgId");
