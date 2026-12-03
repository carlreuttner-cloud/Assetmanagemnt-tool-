-- CreateEnum
CREATE TYPE "KontobewegungArt" AS ENUM ('SONSTIGE_EINNAHME', 'STEUER', 'STEUERBERATER', 'AM_FEE', 'BANKGEBUEHR', 'SONSTIGE_AUSGABE', 'INVESTITION');

-- AlterTable
ALTER TABLE "Planposition" ADD COLUMN     "kontoArt" "KontobewegungArt";

-- CreateTable
CREATE TABLE "Kontobewegung" (
    "id" TEXT NOT NULL,
    "mandantId" TEXT NOT NULL,
    "gesellschaftId" TEXT NOT NULL,
    "konto" TEXT,
    "datum" DATE NOT NULL,
    "art" "KontobewegungArt" NOT NULL,
    "betrag" DECIMAL(14,2) NOT NULL,
    "bezeichnung" TEXT,
    "quelle" TEXT NOT NULL,
    "dokumentId" TEXT,
    "erfasstVonName" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Kontobewegung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Kontobewegung_mandantId_gesellschaftId_datum_idx" ON "Kontobewegung"("mandantId", "gesellschaftId", "datum");

-- AddForeignKey
ALTER TABLE "Kontobewegung" ADD CONSTRAINT "Kontobewegung_mandantId_fkey" FOREIGN KEY ("mandantId") REFERENCES "Mandant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kontobewegung" ADD CONSTRAINT "Kontobewegung_gesellschaftId_fkey" FOREIGN KEY ("gesellschaftId") REFERENCES "Gesellschaft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kontobewegung" ADD CONSTRAINT "Kontobewegung_dokumentId_fkey" FOREIGN KEY ("dokumentId") REFERENCES "Dokument"("id") ON DELETE SET NULL ON UPDATE CASCADE;
