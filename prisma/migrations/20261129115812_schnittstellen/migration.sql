-- AlterEnum
ALTER TYPE "ImportArt" ADD VALUE 'DATEV';

-- CreateTable
CREATE TABLE "ApiSchluessel" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "mitgliedschaftId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "praefix" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erstelltVonId" TEXT,
    "ablaufAm" DATE,
    "letzteNutzungAm" TIMESTAMP(3),
    "widerrufenAm" TIMESTAMP(3),

    CONSTRAINT "ApiSchluessel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApiSchluessel_hash_key" ON "ApiSchluessel"("hash");

-- CreateIndex
CREATE INDEX "ApiSchluessel_mandantId_idx" ON "ApiSchluessel"("mandantId");

-- CreateIndex
CREATE INDEX "ApiSchluessel_mitgliedschaftId_idx" ON "ApiSchluessel"("mitgliedschaftId");

-- AddForeignKey
ALTER TABLE "ApiSchluessel" ADD CONSTRAINT "ApiSchluessel_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiSchluessel" ADD CONSTRAINT "ApiSchluessel_mitgliedschaftId_fkey" FOREIGN KEY ("mitgliedschaftId") REFERENCES "Mitgliedschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
