-- CreateEnum
CREATE TYPE "MietaenderungArt" AS ENUM ('MIETERHOEHUNG', 'INDEXANPASSUNG', 'STAFFEL', 'MIETERWECHSEL', 'KORREKTUR', 'BEFRISTETE_MINDERUNG', 'MINDERUNG_ENDE');

-- CreateEnum
CREATE TYPE "MinderungGrund" AS ENUM ('SCHADEN', 'MANGEL', 'KLAGE', 'VERGLEICH', 'SONSTIGES');

-- AlterTable
ALTER TABLE "Notiz" ADD COLUMN     "einheitId" TEXT;

-- CreateTable
CREATE TABLE "Mietaenderung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "mietverhaeltnisId" TEXT NOT NULL,
    "datum" DATE NOT NULL,
    "art" "MietaenderungArt" NOT NULL,
    "minderungGrund" "MinderungGrund",
    "minderungVon" DATE,
    "minderungBis" DATE,
    "notiz" TEXT,
    "entschiedenVonId" TEXT,
    "entschiedenVon" TEXT NOT NULL,
    "entschiedenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Mietaenderung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Mietaenderung_mandantId_idx" ON "Mietaenderung"("mandantId");

-- CreateIndex
CREATE UNIQUE INDEX "Mietaenderung_mietverhaeltnisId_datum_key" ON "Mietaenderung"("mietverhaeltnisId", "datum");

-- CreateIndex
CREATE INDEX "Notiz_mandantId_einheitId_idx" ON "Notiz"("mandantId", "einheitId");

-- AddForeignKey
ALTER TABLE "Mietaenderung" ADD CONSTRAINT "Mietaenderung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mietaenderung" ADD CONSTRAINT "Mietaenderung_mietverhaeltnisId_fkey" FOREIGN KEY ("mietverhaeltnisId") REFERENCES "Mietverhaeltnis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notiz" ADD CONSTRAINT "Notiz_einheitId_fkey" FOREIGN KEY ("einheitId") REFERENCES "Einheit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
