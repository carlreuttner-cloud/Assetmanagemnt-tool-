-- CreateEnum
CREATE TYPE "BewirtschaftungArt" AS ENUM ('VERWALTUNG', 'INSTANDHALTUNG', 'BETRIEBSKOSTEN', 'SONSTIGES');

-- AlterTable
ALTER TABLE "Haus" ADD COLUMN     "kaufnebenkosten" DECIMAL(14,2),
ADD COLUMN     "kaufnebenkostenQuelle" TEXT;

-- AlterTable
ALTER TABLE "Mietverhaeltnis" ADD COLUMN     "optionEnde" DATE;

-- CreateTable
CREATE TABLE "Bewirtschaftungskosten" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "hausId" TEXT NOT NULL,
    "jahr" INTEGER NOT NULL,
    "art" "BewirtschaftungArt" NOT NULL,
    "betrag" DECIMAL(14,2) NOT NULL,
    "quelle" TEXT,
    "stichtag" DATE,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bewirtschaftungskosten_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Bewirtschaftungskosten_mandantId_idx" ON "Bewirtschaftungskosten"("mandantId");

-- CreateIndex
CREATE INDEX "Bewirtschaftungskosten_hausId_idx" ON "Bewirtschaftungskosten"("hausId");

-- CreateIndex
CREATE UNIQUE INDEX "Bewirtschaftungskosten_hausId_jahr_art_key" ON "Bewirtschaftungskosten"("hausId", "jahr", "art");

-- AddForeignKey
ALTER TABLE "Bewirtschaftungskosten" ADD CONSTRAINT "Bewirtschaftungskosten_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bewirtschaftungskosten" ADD CONSTRAINT "Bewirtschaftungskosten_hausId_fkey" FOREIGN KEY ("hausId") REFERENCES "Haus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

