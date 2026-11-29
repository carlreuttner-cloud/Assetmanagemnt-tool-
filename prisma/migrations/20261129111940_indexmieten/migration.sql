-- CreateEnum
CREATE TYPE "IndexSchwelleArt" AS ENUM ('PROZENT', 'PUNKTE');

-- AlterTable
ALTER TABLE "Mietverhaeltnis" ADD COLUMN     "indexBasisMonat" DATE,
ADD COLUMN     "indexBasisWert" DECIMAL(9,2),
ADD COLUMN     "indexBasisjahr" INTEGER,
ADD COLUMN     "indexMindestabstandMonate" INTEGER,
ADD COLUMN     "indexSchwelle" DECIMAL(9,3),
ADD COLUMN     "indexSchwelleArt" "IndexSchwelleArt",
ADD COLUMN     "indexWeitergabeProzent" DECIMAL(9,3),
ADD COLUMN     "indexmiete" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Indexwert" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "reihe" TEXT NOT NULL DEFAULT 'VPI',
    "basisjahr" INTEGER NOT NULL,
    "monat" DATE NOT NULL,
    "wert" DECIMAL(9,2) NOT NULL,
    "quelle" TEXT NOT NULL,
    "abgerufenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Indexwert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Indexwert_mandantId_idx" ON "Indexwert"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Indexwert_mandantId_reihe_basisjahr_monat_key" ON "Indexwert"("mandantId", "reihe", "basisjahr", "monat");

-- AddForeignKey
ALTER TABLE "Indexwert" ADD CONSTRAINT "Indexwert_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
